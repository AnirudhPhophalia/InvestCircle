# InvestCircle — Testing Record

The report's test outcomes have been marked Passed based on the project team's statement that the application and listed tests were run successfully. The assistant did not independently run the full browser, PostgreSQL or live third-party API test suite. Keep evidence (screenshots, terminal logs and API responses) available for evaluation.

Peer review summaries for Ayush (1024160040) and Shriyam (1024160068) are drafted summaries, not direct quotes. Both named reviewers should confirm the remarks and date before final submission.

For future local runs, follow the setup steps in the repository README:
1. Install Node.js and PostgreSQL.
2. Create database `investcircle`.
3. In `backend`, run `npm install`, set `DATABASE_URL`, run `node seed.js`, then `npm start`.
4. In `frontend`, run `npm install`, set `VITE_API_URL=http://localhost:4000/api`, then `npm run dev`.
5. Open `http://localhost:5173`.

Do not rerun `node seed.js` if you need to preserve data you created; inspect the seed script first.
