DRIVEEASE - UPDATED CAR RENTAL MANAGEMENT SYSTEM
Head Admin: Ayesha Khan | Currency: PKR

UPDATED FEATURES
- Redesigned professional navy/blue/cyan theme
- Fleet page with all seeded cars and instant car search
- Admin profile page: name, Gmail, phone, photo URL and office address
- Fictional/demo office location: Gulgasht Colony, Multan, Pakistan (not a verified business address)
- Quick search across customer name/email/phone, car, registration and booking ID
- Employee salary records and salary history
- Late-return fine calculation
- Damage report with description, fine amount and optional photo URL
- Existing customer accounts, booking history, role access, reports, expenses and SQLite database retained

RUN ON WINDOWS
1. Install Node.js (LTS) from https://nodejs.org/
2. Close and reopen VS Code.
3. Open this whole DriveEase folder in VS Code.
4. Terminal > New Terminal.
5. Run: npm install
6. Then run: npm start
7. Open http://localhost:3000 in Chrome.

HEAD ADMIN DEMO LOGIN
Email: admin@driveease.pk
Password: ChangeMe123!
Change this password before any real use.

IMPORTANT DEMO / SAFETY NOTES
- Office location is fictional sample data for a student demonstration.
- No real customer GPS tracking is implemented. Real location access requires informed customer permission and a secure location service.
- Profile and car/damage images currently use image URLs; they are not file uploads. Use trusted image URLs.
- Damage report and salary history are stored in the local SQLite database.
- Payments remain manual/demo records only. No bank/card transaction occurs.
- Sample vehicle records and rates are illustrative; replace with your scenario data.
- This project is intended for local academic demonstration, not production deployment. Security review, HTTPS, secure session storage, backups, validation, access controls and privacy/legal review are required before public use.
- Database file driveease.sqlite is created on first start. Do not delete it if you want to keep saved records.

NOTE: This updated package was syntax-checked, but it has not been run on your laptop. Please run npm install and npm start and share any error screenshot so it can be fixed.
