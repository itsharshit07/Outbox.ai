# Five-minute demo script

Replace the placeholder video URL in the README with a Loom, Google Drive, or unlisted YouTube link after recording.

## 0:00-0:30 - Introduce the running services

Show the frontend at `http://localhost:3000`, the worker terminal running `npm run worker`, and Bull Board at `http://localhost:4000/admin/queues`.

## 0:30-1:30 - Schedule emails

1. Sign in with Google.
2. Click **New campaign**.
3. Add a sender email, subject, and body.
4. Upload a small CSV or text file containing two or three recipient addresses.
5. Set the start time about two minutes ahead, use a visible delay such as 5 seconds, and schedule the campaign.
6. Show the new rows in the **Scheduled** tab and the delayed jobs in Bull Board.

## 1:30-2:30 - Show completed emails

1. Wait for the scheduled time.
2. Show the Bull Board jobs completing.
3. Open the **Sent** tab and show the status and sent timestamp.
4. Open the Ethereal message preview to demonstrate the fake SMTP delivery.

## 2:30-3:30 - Demonstrate restart persistence

1. Schedule another email at least two minutes in the future.
2. Stop the worker with `Ctrl+C` before its due time.
3. Start it again with `npm run worker`.
4. Show that the scheduled job still exists in Bull Board and delivers at its original time.

## 3:30-4:30 - Demonstrate pacing and rate limiting

1. Set a small hourly limit, such as 2, and a visible delay, such as 5 seconds.
2. Schedule four or more recipients from the same sender.
3. Show the first jobs process with a delay between sends.
4. Show remaining jobs delayed after the sender reaches its hourly limit. If Slack is connected, show the single rate-limit notification.

## 4:30-5:00 - Close

Summarize that Next.js/Vercel handles the dashboard and API while the persistent Railway worker handles BullMQ processing, rate limits, SMTP, and queue visibility.
