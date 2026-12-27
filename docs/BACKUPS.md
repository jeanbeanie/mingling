# Database backups

The production database is backed up every night. This page explains what runs, where the
backups go, how long they are kept, and how to check that a backup can be restored.

## What runs and when

A Railway service named `backup` runs at 09:00 UTC every day (Railway cron uses UTC). It is built
from `Dockerfile.backup` at the repo root. Set `RAILWAY_DOCKERFILE_PATH=Dockerfile.backup` on that
service so Railway uses this file and not the API `Dockerfile`.

The service reaches the database over Railway's private network, using the same `DATABASE_URL`
reference the `api` service uses. It has no domain and no healthcheck. Its restart policy is
Never, so a failed run is not retried by Railway.

The image is `postgres:17-alpine` plus `rclone`, `age` and `curl`. The base is Postgres 17 so
that `pg_dump` matches the server major version. See "Moving to Postgres 18" below.

Each run does this, in order:

1. Pings the healthchecks start URL, if `BACKUP_HEALTHCHECK_URL` is set.
2. Runs `pg_dump` in custom format, with `--no-owner --no-privileges`. The run stops after 900
   seconds.
3. Encrypts the dump with `age`, using the public key in `BACKUP_AGE_RECIPIENT`. The plain dump is
   deleted after encryption.
4. Uploads the encrypted file to `BACKUP_DEST` with one `PutObject` call. The run stops after 900
   seconds.
5. Pings the healthchecks success URL, if it is set.

If any step fails, the script prints `backup failed: <step>`, pings the healthchecks `/fail`
URL, and exits with a non zero code. A failed ping never fails the backup.

The job deletes nothing. It writes one new file per night. Old backups are removed by the bucket
lifecycle rules, see "Retention".

## What a backup is

Each backup is one file named:

```
postgres/mingling-<UTC stamp>.dump.age
```

For example `postgres/mingling-2026-12-28T090000Z.dump.age`. The stamp is the UTC time the run
started. The file is a `pg_dump` custom format dump, encrypted with [age](https://age-encryption.org).
An age file starts with the text `age-encryption.org/v1`.

Only the holder of the age private key can read a backup. The private key is never stored in
Railway or in this repo. Keep a copy of it somewhere safe and offline, such as a password
manager. If the private key is lost, no backup can be read.

The files are stored in an AWS S3 bucket. The bucket name is set in the `BACKUP_DEST` variable,
and is not written in this repo.

## Retention

The bucket has two lifecycle rules:

- **Rule 1, dumps:** a dump is hidden 30 days after upload. Its data is deleted about 7 days
  later, so each dump is really gone at about day 37.
- **Rule 2, unfinished uploads:** unfinished multipart uploads are removed after 7 days. Only
  dumps over 200 MiB use multipart upload, so this rule matters only for large dumps.

Versioning is on. A new file with the same name keeps the old data as an older version, which the
rule 1 deletion removes later. Because every run writes a new name, versioning mostly guards
against a future bug that reuses a name.

Retention does not cover everything. It does not protect against someone with full access to
the AWS account.

## Bucket and IAM settings

Set these in the AWS console. They are not in code.

- **Block Public Access:** on, for the whole bucket.
- **Default encryption:** SSE-S3. S3 encrypts the stored data. This is in addition to age.
- **Versioning:** on.
- **Lifecycle:** the two rules in "Retention".
- **IAM user:** one user for the backup job, with no groups and no console password. It has
  one access key, for Railway.
- **IAM policy:** the only policy on that user. It is this JSON, with the bucket name in place of
  `<bucket>`:

  ```json
  {
    "Version": "2012-10-17",
    "Statement": [
      {
        "Sid": "PutBackupsOnly",
        "Effect": "Allow",
        "Action": "s3:PutObject",
        "Resource": "arn:aws:s3:::<bucket>/postgres/*"
      }
    ]
  }
  ```

Do not attach broad policies such as `AmazonS3FullAccess` to this user. Such a policy would let the
key read and delete backups.

Check the policy with the IAM policy simulator. `s3:PutObject` on a `postgres/` key should be
allowed. Every other action, and every other path, should be denied. Run the simulator again after
any change to the backup user.

Why the key only needs `PutObject`: the image sets these rclone options, so rclone makes no other
calls:

- `no_check_bucket`: by default rclone tries to create the bucket before uploading. That needs
  `s3:CreateBucket`. The bucket already exists.
- `no_head` and `no_head_object`: by default rclone reads the object back after upload, and checks
  whether the destination prefix is a file. Both reads need `s3:GetObject`. The upload is still
  checked, because S3 rejects a body that does not match the `Content-MD5` rclone sends.
- The region is set in the `RCLONE_CONFIG_OFFSITE_REGION` variable, so rclone does not need a
  region lookup.

The rclone options are set as `RCLONE_CONFIG_OFFSITE_*` variables in `Dockerfile.backup`. Settings
that are not secret live there. The key and the region live in Railway.

## Variables

Names only. Values are set in Railway, never in the repo.

| Variable | Where it is set | What it is for |
| --- | --- | --- |
| `DATABASE_URL` | Railway, reference to the Postgres service | Database to dump |
| `BACKUP_AGE_RECIPIENT` | Railway | age public key that encrypts the dump |
| `BACKUP_DEST` | Railway | Destination, `offsite:<bucket>/postgres` |
| `RCLONE_CONFIG_OFFSITE_REGION` | Railway | Region of the bucket |
| `RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID` | Railway | Access key ID of the backup user |
| `RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY` | Railway | Secret of that access key |
| `BACKUP_HEALTHCHECK_URL` | Railway, optional | healthchecks.io ping URL |
| `RAILWAY_DOCKERFILE_PATH` | Railway, on the `backup` service | Set to `Dockerfile.backup` |

The rclone settings in `Dockerfile.backup` (`RCLONE_CONFIG_OFFSITE_TYPE`, `_PROVIDER`,
`_NO_CHECK_BUCKET`, `_NO_HEAD` and `_NO_HEAD_OBJECT`) are not secret and are not set in Railway.

## Alerts

Set `BACKUP_HEALTHCHECK_URL` to a check on healthchecks.io. The job pings the URL when a run starts,
pings it with `/fail` when a step fails, and pings the base URL when the upload succeeds. Set the
check so an alert goes out when no success ping arrives within the expected window.

## Key rotation

Rotate the access key once a year, or at once if it may have leaked.

1. In the AWS console, create a second access key for the backup user. A user can hold two keys.
2. In Railway, update `RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID` and
   `RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY` on the `backup` service to the new key.
3. Start a run by hand and check that it succeeds, with a new file in the bucket.
4. Deactivate the old key, then delete it after a few days. The key's "last used" date shows
   whether anything still uses it.

## Restore test

Test a restore with a real nightly dump, in a throwaway local database. You need Docker, the
`mingling-backup` image built from `Dockerfile.backup`, and the age private key on your machine.

1. Download one dump from the bucket. Do not put it in the repo.
2. Run:

   ```sh
   ops/backup/restore-check.sh <dump file> <age identity file>
   ```

   This starts a throwaway PostGIS container, restores the dump into it with `restore.sh`, and
   prints `schema_migrations` and the list of tables in `public`. The restore runs as your own user,
   so a key file with mode 600 works. The container, its data volume and its network are removed on
   exit.

3. Pass a SQL query as the third argument to check other data.

`ops/backup/round-trip.sh` runs the same steps with a seeded test database and a new key. It also
checks that a wrong database password, a bad age key and an unwritable destination each stop the
job with no file written. CI runs it as the `Backup image round trip` job.

## Restoring into Railway in an emergency

This has not been rehearsed yet. The rehearsal is part of PR 14.

1. Create a new PostGIS service in the Railway project.
2. Download the dump you want, and run `ops/backup/restore.sh` from a one off container on the
   private network. The arguments are the encrypted dump, the age identity file and the target
   database URL.
3. Check the restored data before pointing the app at it.

`restore.sh` uses `--exit-on-error`, so a restore stops at the first error.

## Keeping the private key safe

- The age private key is needed to read any backup. Keep it out of the repo, out of Railway and
  out of logs.
- Keep at least one copy somewhere safe and offline.
- Only the public key (`BACKUP_AGE_RECIPIENT`) is needed for backups.

## AWS account plan

An AWS account on the Free plan closes about 6 months after it was opened, or when its credits run
out. After that, AWS deletes the content of the account after a further grace period. So the
account must be moved to the Paid plan, or the backup destination must be moved to another
provider, before then.

Moving the destination needs only different `RCLONE_CONFIG_OFFSITE_*` settings and different
variables. The scripts stay the same. Test a restore after any move.

## Moving to Postgres 18

Update `Dockerfile.backup` first, to a `postgres:18-alpine` base. The CI job checks the `pg_dump`
major version, so it must be changed too. A `pg_dump` older than the server cannot dump it.
