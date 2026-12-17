# ClassMate

**ClassMate** is a university academic collaboration and classroom management platform. It brings course information, learning resources, announcements, academic schedules, attendance, assessments, presentation coordination, and an AI study assistant together in role-specific dashboards for students, Class Representatives (CRs), faculty, and administrators.

This repository contains two separate applications: a Next.js web client and an Express.js API backed by MongoDB.

## Table of Contents

- [Project Overview](#project-overview)
- [Project Objectives](#project-objectives)
- [Key Features](#key-features)
- [User Roles and Permissions](#user-roles-and-permissions)
- [AI-Powered Features](#ai-powered-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Folder Structure](#project-folder-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [Running the Project Locally](#running-the-project-locally)
- [Available Scripts](#available-scripts)
- [API Overview](#api-overview)
- [Database Overview](#database-overview)
- [Testing](#testing)
- [Deployment Guide](#deployment-guide)
- [Screenshots and Demo](#screenshots-and-demo)
- [Project Team](#project-team)
- [Academic Project Information](#academic-project-information)
- [Future Improvements](#future-improvements)
- [License](#license)

## Project Overview

ClassMate gives students and university staff a shared, course-oriented workspace. Students can discover courses and request enrollment, find course materials and academic updates, review attendance and published grades, coordinate presentations, and use the AI assistant. CRs and faculty can manage academic resources and course activities within their permissions, while administrators manage courses, accounts, and enrollment requests.

The client sends API requests through a Next.js rewrite. The Express application handles authentication, authorization, academic data, file access, and AI requests. MongoDB stores application data and sessions; PDF files are stored on the API server's local filesystem.

## Project Objectives

- Organize course communication and learning resources in one shared platform.
- Give students and academic staff tools appropriate to their roles.
- Support course operations such as enrollment, attendance, assessment records, and presentation coordination.
- Make approved course materials and academic records discoverable through a context-aware AI assistant.
- Provide administrators with centralized course, user, and enrollment management.

## Key Features

- **Role-based dashboards:** Separate views for students, CRs, faculty, and administrators.
- **Accounts and sessions:** Student self-registration, sign-in and sign-out, profile updates, and persistent server-side sessions.
- **Courses and enrollment:** Course discovery, student enrollment requests, administrative review, and course roster management.
- **Assignments and announcements:** Course-scoped assignment information and announcements, with create, edit, and delete operations for authorized staff. Students can view assignments; an assignment submission workflow is not implemented.
- **Course notes:** Authorized CRs and administrators can upload, update, and remove course PDFs. Course members can view or download accessible files.
- **Quiz Paper library:** Upload, search, preview, and download course quiz-paper PDFs. Uploads have pending, approved, and rejected states; administrators moderate submissions. A contributor leaderboard awards points for approved contributions.
- **Question Bank:** Browse and filter course questions by text, type, topic, and difficulty. Authorized staff can create, edit, and delete entries. Supported question types include multiple choice, true/false, and short answer; this is a question library, not an interactive quiz-taking engine.
- **Presentations:** Authorized staff can create a course presentation group with topics, deadlines, and presentation dates. Students can select available topics and submit or replace presentation filename/URL details; staff can assign, lock, or unassign topics. The API stores these submission details, but no presentation-file upload service is provided.
- **Attendance:** Faculty can record course attendance and review attendance summaries. Students can review their attendance information. A separate faculty schedule-based attendance view is also implemented.
- **Gradebook:** Faculty can create assessments, record marks, and publish or reopen results. Students and CRs can view published assessment information according to course access.
- **Class schedules and academic calendar:** Faculty and administrators can manage class schedule entries. The academic calendar surfaces assignment deadlines and presentation dates.
- **Notifications:** In-app, account-specific notifications can be marked read individually or all at once.
- **AI conversations:** Authenticated users can maintain private conversation histories with the academic assistant.

## User Roles and Permissions

The API enforces role checks and course-level access; hiding a control in the client is not the authorization boundary.

| Role | Main capabilities |
| --- | --- |
| **Student** | Register as a student, request enrollment in available courses, view course information and academic resources, review assignments, announcements, attendance, and published grades, select presentation topics and submit presentation details, browse study questions and quiz papers, upload quiz papers, and use the AI assistant. |
| **CR (Class Representative)** | Work with assigned course content, including authorized announcements, assignments, presentation coordination, and question-bank entries; view course information and academic records available to the role; upload quiz papers and use the AI assistant. Course-linked resource permissions are checked by the API. |
| **Faculty** | Manage assigned courses' assignments, announcements, schedules, attendance, gradebook assessments and marks, and presentation groups; view course resources and use the AI assistant. |
| **Administrator** | Manage users and roles, courses and rosters, enrollment requests, announcements, schedules, presentation groups, and other administrative data; moderate quiz-paper uploads and use the AI assistant. |

Public registration creates a **student** account. Other role accounts are created through the administrator user-management API.

## AI-Powered Features

The AI assistant is implemented in the Express backend using Google's Gemini API (`@google/genai`). It is available to authenticated users in all four roles.

For each question, the backend retrieves up to six text-search matches from course-note PDFs and **approved** quiz-paper PDFs within courses the user is authorized to access. It can also add relevant authorized assignments and announcements to the prompt. PDF text is extracted and indexed in MongoDB as overlapping chunks; indexing is attempted when a note is uploaded or updated and when a quiz paper is approved. A startup backfill attempts to index existing notes and approved papers.

The assistant returns source information when ClassMate material was retrieved and distinguishes that from general-knowledge answers. Conversation history is stored per user in MongoDB. Requests are limited to 10 per user per minute in each running API process, and retryable Gemini failures are retried up to three times.

**Configuration is required:** set `GEMINI_API_KEY` and `GEMINI_MODEL` in the backend environment to enable Gemini responses. Without them, the chat endpoint returns a configuration error. The assistant does not search the public web, and the repository does not configure a hosted AI knowledge or file-storage service.

## Technology Stack

| Area | Technologies |
| --- | --- |
| Web client | Next.js 16 App Router, React 19, Tailwind CSS 4 |
| API | Node.js, Express 5 |
| Database and sessions | MongoDB Node.js driver, `connect-mongo`, `express-session` |
| Authentication | `bcrypt` password hashing, cookie-based sessions |
| PDF processing | Multer local-disk uploads, `pdf-parse` text extraction |
| AI | Google Gemini through `@google/genai` |
| Client utilities | Lucide icons, React Icons, SweetAlert2 |
| Tests | Node.js built-in `node:test` on the backend |

## System Architecture

```mermaid
flowchart LR
    Browser[User browser] -->|Web application| Next[Next.js client<br/>classmate-client]
    Next -->|/api/* rewrite<br/>API_URL| Express[Express API<br/>classmate-server]
    Express -->|Application records and sessions| Mongo[(MongoDB)]
    Express -->|PDF upload, preview, download| Disk[API server local uploads directory]
    Express -->|AI generation| Gemini[Google Gemini API]
    Express -->|PDF text chunks and conversation history| Mongo
```

In local development, Next.js runs on port `3000` and the API defaults to port `5001`. The browser makes same-origin `/api/...` requests to Next.js, which forwards them to the API using `API_URL`. The API uses an HTTP-only session cookie and MongoDB-backed session storage.

## Project Folder Structure

```text
ClassMate/
├── classmate-client/
│   ├── public/                 # Static assets, including the project logo
│   ├── src/
│   │   ├── app/                # Landing, login/register, and role dashboards
│   │   ├── components/
│   │   │   ├── admin/          # Course, account, and enrollment administration
│   │   │   ├── crDashboard/    # CR presentation tools
│   │   │   ├── faculty/        # Faculty course, schedule, and attendance tools
│   │   │   ├── shared/         # Reusable academic modules and AI assistant
│   │   │   └── studentDashboard/
│   │   └── lib/                # Client API and storage helpers
│   ├── next.config.mjs         # API rewrite configuration
│   └── package.json
└── classmate-server/
    ├── config/                 # MongoDB initialization and background jobs
    ├── controllers/            # API handlers and backend tests
    ├── middleware/             # Authentication and PDF upload handling
    ├── routes/                 # Express API route groups
    ├── scripts/                # Standalone job runner and migration script
    ├── utils/                  # Course access, notifications, and AI indexing
    ├── index.js                # Express app and middleware setup
    ├── server.js               # API startup
    └── package.json
```

## Installation and Setup

Install **Node.js and npm**, then make MongoDB available through MongoDB Atlas or a local **replica-set** deployment. Some enrollment and gradebook operations use MongoDB transactions, which require a replica set (a standalone local `mongod` is not sufficient for those workflows). The repository does not specify a Node.js version in its package manifests; use a Node.js release supported by the installed Next.js version.

Clone the repository and install the two applications separately:

```bash
git clone https://github.com/saheen-shuvo/ClassMate.git
cd ClassMate

cd classmate-client
npm ci
cd ../classmate-server
npm ci
```

The commands above work in macOS and Linux terminals, Windows PowerShell, and Windows Command Prompt. Create the backend `.env` and client `.env.local` files as described in [Environment Variables](#environment-variables). These files are local configuration and must not be committed.

## Environment Variables

There are no committed `.env.example` files. Create the following files with your own values; the examples below are safe placeholders, not credentials.

**`classmate-server/.env`**

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection URI. Example for a local server: `mongodb://127.0.0.1:27017`. |
| `DB_NAME` | Yes | Database name, for example `classmate_dev`. |
| `SESSION_SECRET` | In production | Secret used to sign session cookies. Supply a long, unique, randomly generated value. Production startup fails if it is missing. Development has a built-in fallback; do not use that fallback in production. |
| `PORT` | No | Express listening port. Defaults to `5001`. |
| `NODE_ENV` | No | Set to `production` for deployed API behavior; otherwise omit or use `development` locally. |
| `CLIENT_URL` | Recommended | Exact frontend origin allowed by the API's CORS and write-origin checks, for example `http://localhost:3000`. In production, set this to the deployed frontend origin. The API also allows `https://classmate-client.vercel.app`. |
| `GEMINI_API_KEY` | For AI | Gemini API key. Keep it only in the backend environment; never expose it in the client. |
| `GEMINI_MODEL` | For AI | Gemini model identifier supported by the configured API key, for example `your-supported-gemini-model`. |

**`classmate-client/.env.local`**

| Variable | Required | Description |
| --- | --- | --- |
| `API_URL` | No | Backend origin used by the Next.js `/api/:path*` rewrite. Defaults to `http://localhost:5001`; provide the backend origin without an `/api` suffix. |

Example local placeholders:

```dotenv
# classmate-server/.env
MONGODB_URI=mongodb://127.0.0.1:27017
DB_NAME=classmate_dev
SESSION_SECRET=replace-with-a-long-random-local-secret
PORT=5001
NODE_ENV=development
CLIENT_URL=http://localhost:3000
GEMINI_API_KEY=replace-with-your-own-key
GEMINI_MODEL=your-supported-gemini-model
```

```dotenv
# classmate-client/.env.local
API_URL=http://localhost:5001
```

The AI variables are optional for starting the API, but the AI chat endpoint cannot generate responses without both. In production, the API sets secure cross-site session cookies; use HTTPS and configure the frontend and API origins correctly.

## Running the Project Locally

Run the API and client in separate terminals from the repository root.

**Terminal 1 — backend:**

```bash
cd classmate-server
npm run dev
```

**Terminal 2 — frontend:**

```bash
cd classmate-client
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The API listens at [http://localhost:5001](http://localhost:5001) by default. Its `/` endpoint is a basic health response, and `/test-db` checks MongoDB connectivity.

## Available Scripts

Run each command from its application directory.

| Application | Command | Description |
| --- | --- | --- |
| Client | `npm run dev` | Start the Next.js development server. |
| Client | `npm run build` | Create a production build. |
| Client | `npm run start` | Serve the production build. |
| Client | `npm run lint` | Run ESLint. |
| Server | `npm run dev` | Start the Express API with Nodemon. |
| Server | `npm start` | Start the Express API with Node.js. |
| Server | `npm run jobs` | Start the standalone background-job process. |

The API also starts quiz-paper credit reconciliation and AI-document backfill when its server process starts. `npm run jobs` runs the job process independently; no external job scheduler or hosted worker configuration is included.

## API Overview

All application endpoints are under `/api`. Most protected endpoints require the session cookie established by login. Role and course access vary by operation.

| Prefix | Purpose |
| --- | --- |
| `/api/auth` | Register, log in, inspect the current account, log out, and update the profile. |
| `/api/admin` | Administrator overview and user management. |
| `/api/courses` | Read courses and manage courses or course rosters (administrator operations). |
| `/api/enrollment-requests` | Discover available courses, create student requests, and review requests as an administrator. |
| `/api/assignments` | Read and manage course assignments. |
| `/api/announcements` | Read and manage academic announcements. |
| `/api/course-notes` | List accessible course notes; upload, update, delete, preview, and download PDF resources where authorized. |
| `/api/presentations` | Manage presentation groups and topic assignments; select topics and submit presentation details. |
| `/api/class-schedules` | Manage faculty class schedule entries. |
| `/api/attendance` | Read attendance courses and sessions, record course attendance, and manage faculty schedule attendance. |
| `/api/gradebook` | Read courses, assessments, and marks; manage assessments, marks, and publication as authorized. |
| `/api/questions` | Browse, create, update, and delete Question Bank entries. |
| `/api/quiz-papers` | Upload, filter, moderate, preview, download, and remove quiz-paper PDFs; retrieve contributor rankings. |
| `/api/notifications` | List notifications and mark them read. |
| `/api/ai` | Create, retrieve, list, and delete private AI conversations; send chat messages. |

The server also provides `GET /` and `GET /test-db` health-check endpoints. See the corresponding files in `classmate-server/routes/` for the individual HTTP methods and access middleware.

## Database Overview

The API connects to MongoDB using `MONGODB_URI` and `DB_NAME`. It creates required indexes during initialization. Application collections include:

- `users`, `courses`, and `enrollmentRequests`
- `assignments`, `announcements`, `presentations`, `classSchedules`
- `attendanceSessions` and `courseAttendanceSessions`
- `gradebookAssessments` and `gradebookMarks`
- `courseNotes`, `quizPaperUploads`, and `questions`
- `notifications` and `contributorCredits`
- `aiDocumentChunks` and `aiConversations`
- `sessions` for `express-session` data

PDF metadata and access information are stored in MongoDB, but the PDF contents are written to `classmate-server/uploads/course-notes/` or `classmate-server/uploads/quiz-papers/`. Uploads are limited to one PDF of at most 15 MiB per request. These directories are ignored by Git. They are local server storage—not MongoDB GridFS or a configured cloud object-storage service—so they need a persistent disk and backup plan in deployment.

## Testing

Backend tests use Node.js's built-in `node:test` runner. Run them from `classmate-server` after installing its dependencies:

```bash
node --test
```

The test files cover AI behavior and knowledge retrieval, course access, enrollment requests, attendance, gradebook, notifications, question-bank operations, quiz-paper behavior, and selected route authorization. The client package provides `npm run lint`; it does not define a test script. No CI test workflow is included in this repository.

## Deployment Guide

The repository includes Next.js configuration for an API rewrite and an allowed Vercel frontend origin, but it does not include Vercel project settings, backend hosting manifests, or a verified live deployment URL.

### Deploying the client to Vercel

1. Import the repository into Vercel and set the project **Root Directory** to `classmate-client`.
2. Keep the framework preset as Next.js and use the standard Next.js build and output settings.
3. Configure `API_URL` in the Vercel project environment variables as the publicly reachable HTTPS **backend origin**, with no `/api` suffix. The rewrite in `next.config.mjs` forwards `/api/*` requests to this origin.
4. Configure and redeploy after changing `API_URL`, since it is read by the Next.js configuration.

The Vercel rewrite proxies requests; it does not deploy the Express API.

### Deploying the API

Deploy `classmate-server` as a Node.js Express application on a host that can reach MongoDB. Set `MONGODB_URI`, `DB_NAME`, `SESSION_SECRET`, `NODE_ENV=production`, `CLIENT_URL`, and—if AI responses are required—`GEMINI_API_KEY` and `GEMINI_MODEL`. Start it with `npm start`. The API uses `PORT` when provided and otherwise listens on `5001`.

Set `CLIENT_URL` to the exact deployed frontend origin. The API's production session cookies require HTTPS. Because uploaded PDFs are stored on the API server's local filesystem, the hosting environment must provide persistent storage for `classmate-server/uploads/`; ephemeral serverless filesystems are not suitable for retaining these uploads. The repository does not configure a separate production worker or external scheduler. If running `npm run jobs` separately, ensure that the deployment keeps that process alive and that quiz-paper file storage is shared with the API.

## Screenshots and Demo

No product screenshots or verified live demo URL are included in the repository. Add screenshots or a demo link here when they are available.

## Project Team

- **Saheen Alam Shuvo** — Project Lead / Full-Stack Developer
- **Sadik** — Group Member
- **Dipto** — Group Member

## Academic Project Information

ClassMate is a university capstone group project led by Saheen Alam Shuvo. The repository does not identify the university, academic program, course, instructor, or project term; those details are therefore not stated here.

## Future Improvements

The following are potential improvements, not features currently documented as implemented:

- Add a complete assignment submission and feedback workflow.
- Add interactive quiz delivery and scoring alongside the existing question and quiz-paper libraries.
- Add managed, durable object storage for PDFs and define retention and backup policies.
- Add frontend and end-to-end tests, plus automated CI checks.
- Add deployment-specific backend and worker infrastructure documentation once a hosting setup is selected.

## License

No repository-level `LICENSE` file is present. The backend `package.json` lists `ISC` package metadata, but that does not establish a project-wide license for this repository. Confirm and add the intended license before redistributing the project.
