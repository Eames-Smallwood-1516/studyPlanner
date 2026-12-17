# MIT 18.06 Study Planner

A shared 10-week study site for MIT OpenCourseWare's Spring 2010 Linear Algebra course. It includes 35 linked videos, the original 10 problem sets, three midterms, and a final. The problem numbers use Gilbert Strang's *Introduction to Linear Algebra*, fourth edition.

The [GitHub Pages preview](https://eames-smallwood-1516.github.io/studyPlanner/) includes the course modules, assignments, and solutions. Run the Node app for accounts, progress tracking, PDF submissions, and peer grading.

## Run

With Node.js 22.13 or newer, run:

```sh
npm start
```

Open http://127.0.0.1:3000. Accounts, lecture completion, submissions, and reviews are stored in `data/planner.sqlite`.

Everyone in a study group needs to use the same running instance. For an HTTPS deployment behind a reverse proxy, set `SECURE_COOKIE=1`. Set `HOST` and `PORT` to change the listen address, and place `DATA_DIR` on a persistent volume if the default data directory will be replaced during deployment.

## How the course works

- Sign up with a username and email. Save the generated access key for future sign-ins, including on other devices. Email is collected at sign-up and has no verification or account recovery flow.
- Each account's 10-week calendar begins on its signup date. Homework is generally due on day six of each study week. Exams and the final week's homework have their own due dates. Late submissions are accepted.
- Mark lectures watched and submit one PDF per homework or exam, up to 10 MB. Each upload is assigned to another account with the fewest pending reviews. If you're the only member, it is assigned when a peer signs up.
- Peer reviewers can download their assigned PDF and send a score and feedback. Everyone can see classmates' completion totals on the leaderboard. Submission files and grades are visible to the author and assigned reviewer.
