# Whitaker’s Driving School Leeds

A single-instructor driving school diary. Python 3.10+, SQLite and browser JavaScript. No frontend build step.

## GitHub Pages

Sign up with fictional information and a unique test password. Sign out and use the same sign-in form with admin / password to review requests in the same browser profile. This is a client-side simulation with no server authentication or cross-device storage. Google sign-in is disabled.

## Run the local demo

Extract the archive before running Start.cmd on Windows. Alternatively run `python app.py` and visit http://127.0.0.1:8765. On Windows without tzdata, use a UK system clock. Use fictional information only. The local demo is bound to loopback and includes a few sample lessons.

1. Pick a green time and create a learner account with a test email, a password of ten or more characters and LS20 8BX.
2. Send a request. The database holds the time immediately.
3. In a private browser window use the same Sign in form. The local credentials are admin / password. Accept the request and include a meeting point.
4. Return to the learner tab. Within 15 seconds the lesson and message appear. The payment button stays disabled.

## Data and delivery

The public calendar shows status only. SQLite enforces a unique active booking per time even when two requests arrive together. Cancelled and declined rows remain in history. Sessions expire after 12 hours. Run `python -m unittest -v` for isolated request-level tests.

Start.cmd writes Whitakers-Leeds.csv on the Windows Desktop after booking changes. Reserve this filename for the export. Close Excel before editing bookings. If the file was locked, the next successful change refreshes the export. The direct Python command writes under data instead. The instructor can also download the current CSV, including contact details. Keep it private.

Without SMTP the app saves .eml files in data/outbox. To deliver new mail set SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASSWORD and MAIL_FROM in the server environment. Requires STARTTLS. Check failed deliveries in the instructor diary. Local drafts are never sent automatically.

## Before hosting

This is an interview demo. Replace the fictional school, instructor, generated car photo, price, opening times and district list. The map shows five miles around Guiseley station using CARTO and OpenStreetMap. The optional Postcodes.io check uses postcode centres. The instructor verifies exact pick-up eligibility before approval. Payments collect no information.

For a staging deployment use a Python host with HTTPS, a persistent disk, zoneinfo data and a single Gunicorn worker. Set SCHOOL_DATA to a private directory separate from demo data, unset SCHOOL_DEMO and set SCHOOL_ADMIN to a unique random secret of at least 16 characters. Run `gunicorn 'app:init()' --workers 1`. Never expose the local demo server. On a remote host use the authenticated CSV download or configure a secure synchronised folder via SCHOOL_CSV. A hosted server cannot write directly to a separate PC.

Before accepting real learners add verified email ownership, password recovery, an appropriate privacy and retention process, backups and monitored mail retries. Review the deployment and test on the actual host.

## Design research

Local pricing and lesson choices informed the homepage. Postcode search, nearby instruction and course selection informed the booking journey. The layout and brand are original.

- [RARA](https://www.raradrivingschool.co.uk/where-to-find-us/leeds/)
- [Bill Plant](https://www.billplant.co.uk/driving-lessons/where-to-find-us/leeds/)
- [PassWith](https://passwith-drivingschool.com/services)
- [MJ](https://www.mjdrivingschool.co.uk/)
- [AA](https://www.theaa.com/driving-school/locations/luton)
- [BSM](https://www.bsm.co.uk/locations/luton)
- [RED](https://local.reddrivingschool.com/luton/driving-school-luton)
- [driveJohnson’s](https://www.drivejohnsons.co.uk/learners/areas-we-cover/)
- [LDC](https://www.learnerdriving.com/store/driving-courses/)
- [PassMeFast](https://bookings.passmefast.co.uk/)
