# Foundation for configurable course setup and labs

This round only adds the stored data and access rules. Screens come later. Existing courses keep working exactly as they do today: every new setting starts empty, and an empty setting means "behave as today".

## What gets added

1. **Course type stays as it is** (Academic Course or Employment Pathway). Academic Courses get a new **sandbox setting**: none (the default), Full-stack (CPU), ML with GPU, or Full-stack + ML.
2. **Step visibility.** Admins can turn setup steps on or off for one course or for one professor (that setting covers all their courses). The app checks the course setting first, then the professor's, then the default list for that course type.
3. **Default step lists**
   - Academic Course: Upload materials, Review concepts, Lesson plan, Approve diagnostic, Exam settings, Course labs, Project lab, Enrollment and course settings.
   - Employment Pathway: the same list without Course labs and Project lab, with **Capstone** added (today's "Project Lab" step, renamed). DSA questions, Practice pool, Soft skills and Jobs stay as well.
4. **Course labs.** Each academic course gets an ordered list of lab experiments. Each lab has a title, description, environment (CPU or GPU), estimated GPU hours and dataset notes, and moves from Draft to Approved.
5. **Project lab.** Each academic course gets one, with a brief, deadline, GPU budget per team, milestones with due dates and a rubric. It can be **individual or team-based**. For team work, the professor sets the max team size and assigns or approves the teams. For individual work, each student is treated as a team of one, so GPU budgets and grading work the same way in both cases.
6. **Lab usage tracking.** Each launch records the student, the lab, start and end times, GPU seconds used and idle seconds. Events during the session are recorded too: code snapshots, run results, errors and the submission.
7. **GPU cost settings.** Admins set a cost per GPU hour for each sandbox type, a cap on GPU hours per student per course, and an optional total GPU budget per course. **When a student reaches their cap, new launches are blocked.** Sessions already running are not stopped.
8. **Who can see and change what**
   - Admins manage all setup, costs and caps.
   - Professors edit only the labs in their own courses, and see class-level totals only, never one student's sessions.
   - Students see only their own lab data.
