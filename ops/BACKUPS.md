# Backups and restore

Customer orders, Store Balance and payment references live only in MongoDB. Back them up before launch, and prove the restore works.

## Recommended: managed backups
If the database is on MongoDB Atlas, turn on **Continuous Cloud Backup** (point-in-time recovery) in the cluster's Backup settings. Keep at least 7 days of recovery.

## Backup script (any host)
`ops/backup-mongo.sh` writes a compressed dump and keeps the last 14 days.

    MONGO_URI="mongodb+srv://..." BACKUP_DIR=/var/backups/azard ./ops/backup-mongo.sh

Run it every night, for example with cron: `15 2 * * * MONGO_URI=... BACKUP_DIR=... /path/to/ops/backup-mongo.sh`.
Copy the files to a second location (another server or cloud storage). A backup kept only next to the database does not survive losing that server.

## Restore test (do this once before launch, then every quarter)
1. Create an empty scratch database (a free Atlas cluster or a local MongoDB).
2. Run: `BACKUP_FILE=backups/azardstores-<date>.archive.gz RESTORE_URI="mongodb://scratch" ./ops/restore-test.sh`
3. Open the scratch database and compare the counts of orders, users, products and storebalancetransactions with the live database.
4. Write down the date and the result.

## If the live database is lost
1. Stop the API so no new orders are written.
2. Restore the newest good backup into a new database with `mongorestore --uri=<new database> --archive=<file> --gzip`.
3. Point MONGO_URI at the new database and start the API.
4. Orders and payments after the backup time are missing. Check Paystack's transaction list for payments after that time and match them to customers by hand.
