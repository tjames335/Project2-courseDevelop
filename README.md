# Project2-course - Magnenta Course & LMS Platform 🎓

Magnenta is a full-featured, Google Classroom-inspired collaborative learning management system built with **React**, **Tailwind CSS**, and **Supabase (PostgreSQL)**.

---

## 🌟 Key Functional & Security Features

### 1. Dual-Role Architecture
* **Admin**:
  * **Only Admin can create courses** (enforced by PostgreSQL Row Level Security).
  * **Only Admin can add/enroll students** to courses they created.
  * Direct student enrollment by email address.
  * **Atomic Single-Use Invite Code Generator**: Generate and copy single-use join codes.
  * Course Stream announcements with attachments & comment moderation.
  * Coursework management: create assignments and materials with due dates, topics, points, and attachments.
  * Assignment grading & private feedback with full gradebook matrix.
* **Student**:
  * View enrolled courses.
  * **Join course using a single-use invite code**.
  * **Student-to-student adding is strictly prevented**.
  * View class announcements and participate in discussions.
  * Submit coursework (text, files, repository URLs).
  * "Turn In" (with celebration confetti) & "Unsubmit" capability.
  * View grades and feedback.

### 2. Strict One-Student Joining Mechanism (Atomic Concurrency)
> *"admin should be able to copy code of respective course and when he sends to student, the only one-student join to that course is allowed. Meaning, when other student joined with that code, he cannot join."*

* **Implementation**:
  * Each invite code (e.g., `MAG-V9K2-7P4W`) is recorded in `course_invite_codes`.
  * The PostgreSQL stored procedure `redeem_course_invite(p_code TEXT)` executes with `SECURITY DEFINER`.
  * It acquires an exclusive row-level lock using:
    ```sql
    SELECT id, course_id, is_used, used_by FROM course_invite_codes WHERE code = v_code FOR UPDATE;
    ```
  * If `is_used = TRUE` and the caller is not the original claimer, the transaction is **aborted immediately** with error code `20003`:
    `"This invite code has already been claimed by another student. Each code is single-use only."`
  * If a student was removed from a course, reusing their former code is strictly blocked.
  * Concurrent redemption attempts are strictly serialized, eliminating race conditions.

---

## 🗄️ Database & Security Architecture (`supabase/`)

The repository includes complete SQL migration and setup files:

| File | Purpose |
|---|---|
| [`supabase/full_setup.sql`](supabase/full_setup.sql) | **All-in-one script**. Paste into Supabase SQL Editor and click Run. |
| [`supabase/schema.sql`](supabase/schema.sql) | Table definitions (`profiles`, `courses`, `course_invite_codes`, `course_enrollments`, `announcements`, `comments`, `assignments`, `materials`, `submissions`). |
| [`supabase/policies.sql`](supabase/policies.sql) | Strict Row Level Security (RLS) policies preventing unauthorized access. |
| [`supabase/functions.sql`](supabase/functions.sql) | Atomic stored procedures (`redeem_course_invite`, `generate_course_invite_code`, etc.). |

---

## 🚀 Running the Project

### 1. Install & Run Dev Server
```bash
npm install
npm run dev
```

### 2. Connect Live Database (Optional)
Magnenta features a dual-engine architecture:
- **Instant Local Sandbox Mode**: Works out of the box with realistic local storage and transactional single-use joins, perfect for testing immediately.
- **Live Database Mode**: Add your database credentials in `.env`:
  ```env
  VITE_SUPABASE_URL=
  VITE_SUPABASE_ANON_KEY=
  ```

## Authentication deployment

Use Node 22.12+ and serve the production build with `npm start` behind HTTPS.
Set APP_ORIGIN to the exact public HTTPS origin and allow its root URL in Supabase Auth.
The Vite development and preview servers use the same authentication middleware.
Static hosting on its own cannot renew these sessions.

- For existing databases apply only [harden_auth.sql](supabase/harden_auth.sql) after reviewing the policies. It requires the existing signup trigger and profile schema. Never use seed or reset scripts on production.
- Signups start as students. For a new installation, a trusted database administrator assigns the first admin role to a verified user ID. No default password is installed.
- Keep the provider password minimum at 12 and require the current password on updates. The app screens new passwords through the padded Pwned Passwords range API. Only five hash characters leave the server. New password operations pause if screening is unavailable. Direct provider requests need the provider's own breach protection.
- Configure custom SMTP and verify delivery to an address you control before enabling Confirm email. Open recovery links in the same browser and origin that initiated the request. Confirm ownership of the admin mailbox before enabling external mail.
- Configure Cloudflare Turnstile in Supabase and deploy VITE_TURNSTILE_SITE_KEY together. Never put a secret key in a VITE variable. Keep provider rate limits enabled. The additional app limiter is per server process and socket address. Configure proxy limits for shared or distributed deployments.
- Enroll the admin through Account Settings → Two-factor. Verify the first code before relying on protection. Keep a secure authenticator backup.
- Run `node --test scripts/auth.test.js` for isolated SDK and cookie checks. The test never contacts a live auth service.
