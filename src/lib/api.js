import { supabase, isSupabaseConfigured } from './supabase';
import { emitRealtimeEvent, REALTIME_EVENTS } from './realtimeSync';
import { cleanErrorMessage } from './errorHandler';

// Check the same role and authentication level used by the database policies.
async function verifyAdmin(currentUser) {
  if (!supabase || (currentUser && currentUser.role !== 'admin')) return false;
  const { data, error } = await supabase.rpc('is_admin');
  return !error && data === true;
}

/**
 * Unified Backend API
 * Direct Supabase PostgreSQL, Authentication, and Storage integration.
 * All unnecessary local mock fallbacks and localStorage database state have been removed.
 */
export const api = {
  // -------------------------------------------------------------
  // PROFILES
  // -------------------------------------------------------------
  async getProfiles() {
    if (!isSupabaseConfigured || !supabase) return [];
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('full_name', { ascending: true });
      if (!error && Array.isArray(data)) {
        return data;
      }
      return [];
    } catch {
      return [];
    }
  },

  async getProfile(id) {
    if (!id || !isSupabaseConfigured || !supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) return null;
      return data;
    } catch {
      return null;
    }
  },

  async updateAdminCredentials(currentAdminId, { full_name, email, old_password, new_password, password }) {
    const effectiveEmail = (email || '').trim().toLowerCase();
    const effectiveNewPassword = new_password || password || '';

    if (!old_password || !old_password.trim()) {
      throw new Error('Please enter your old password.');
    }

    if (!effectiveNewPassword) {
      throw new Error('Please enter your new password.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to update credentials.');
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.id !== currentAdminId || user.email.toLowerCase() !== effectiveEmail) {
      throw new Error('Please sign in again.');
    }
    const updateData = { password: effectiveNewPassword, current_password: old_password };
    if (full_name && full_name.trim()) updateData.data = { full_name: full_name.trim() };

    const { error: authErr } = await supabase.auth.updateUser(updateData);
    if (authErr) throw new Error(cleanErrorMessage(authErr, 'Failed to update authentication credentials'));

    // 3. Update profiles table
    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentAdminId;

    const profileUpdates = { updated_at: new Date().toISOString() };
    if (full_name && full_name.trim()) profileUpdates.full_name = full_name.trim();

    const { data: updatedProfile, error: profileErr } = await supabase
      .from('profiles')
      .update(profileUpdates)
      .eq('id', adminId)
      .select()
      .single();

    if (profileErr) throw new Error(cleanErrorMessage(profileErr, 'Failed to update administrator profile'));

    return updatedProfile;
  },

  async updateAdminInfo(currentAdminId, { full_name, bio }) {
    const trimmedName = (full_name || '').trim();
    const trimmedBio = bio !== undefined ? bio.trim() : '';

    if (!trimmedName) {
      throw new Error('Admin name cannot be empty.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to update admin info.');
    }

    // 1. Update user metadata in Supabase Auth
    const { error: authErr } = await supabase.auth.updateUser({
      data: { full_name: trimmedName, bio: trimmedBio },
    });
    if (authErr) throw new Error(cleanErrorMessage(authErr, 'Failed to update administrator metadata'));

    // 2. Update profiles table
    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentAdminId;

    const { data, error: profileErr } = await supabase
      .from('profiles')
      .update({
        full_name: trimmedName,
        bio: trimmedBio,
        updated_at: new Date().toISOString(),
      })
      .eq('id', adminId)
      .select()
      .single();

    if (profileErr) throw new Error(cleanErrorMessage(profileErr, 'Failed to update administrator profile'));

    // 3. Emit realtime event
    emitRealtimeEvent(REALTIME_EVENTS.PROFILE_UPDATED, {
      profileId: adminId,
      full_name: trimmedName,
      bio: trimmedBio,
    });

    return data;
  },

  // -------------------------------------------------------------
  // COURSES
  // -------------------------------------------------------------
  async getCourses(userId, role) {
    if (!isSupabaseConfigured || !supabase) return [];

    const authUser = (await supabase.auth.getUser()).data?.user;
    const effectiveUserId = userId || authUser?.id;

    if (role === 'student') {
      let coursesList = [];
      const { data: enrollments, error: enrollErr } = await supabase
        .from('course_enrollments')
        .select(`
          id,
          enrolled_at,
          course_id,
          course:courses!course_id (
            id,
            title,
            section,
            subject,
            room,
            description,
            theme_color,
            banner_gradient,
            created_by,
            created_at,
            updated_at,
            created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
          )
        `)
        .eq('student_id', effectiveUserId)
        .order('enrolled_at', { ascending: false });

      if (!enrollErr && Array.isArray(enrollments)) {
        coursesList = enrollments
          .filter((e) => Boolean(e.course))
          .map((e) => ({
            ...e.course,
            enrollment_id: e.id,
            enrolled_at: e.enrolled_at,
            is_enrolled: true,
            student_count: 0,
          }));
      } else {
        // Fallback simple query
        const { data: simpleEnrollments } = await supabase
          .from('course_enrollments')
          .select('id, course_id, enrolled_at')
          .eq('student_id', effectiveUserId);

        if (Array.isArray(simpleEnrollments) && simpleEnrollments.length > 0) {
          const cIds = simpleEnrollments.map((e) => e.course_id);
          const { data: cData } = await supabase
            .from('courses')
            .select(`
              *,
              created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
            `)
            .in('id', cIds);

          const cMap = new Map((cData || []).map((c) => [c.id, c]));
          coursesList = simpleEnrollments
            .filter((e) => cMap.has(e.course_id))
            .map((e) => ({
              ...cMap.get(e.course_id),
              enrollment_id: e.id,
              enrolled_at: e.enrolled_at,
              is_enrolled: true,
              student_count: 0,
            }));
        }
      }

      // Populate student count for enrolled courses
      const courseIds = coursesList.map((c) => c.id);
      if (courseIds.length > 0) {
        try {
          const { data: countsData } = await supabase
            .from('course_enrollments')
            .select('course_id')
            .in('course_id', courseIds);

          if (Array.isArray(countsData) && countsData.length > 0) {
            const countMap = {};
            for (const row of countsData) {
              countMap[row.course_id] = (countMap[row.course_id] || 0) + 1;
            }
            for (const c of coursesList) {
              if (countMap[c.id] !== undefined) {
                c.student_count = countMap[c.id];
              }
            }
          }
        } catch {
          // keep student_count 0
        }
      }

      return coursesList;
    }

    // Admin role
    const { data, error } = await supabase
      .from('courses')
      .select(`
        *,
        created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio),
        enrollments:course_enrollments(count)
      `)
      .order('created_at', { ascending: false });

    if (error) {
      const { data: fallbackData, error: fbErr } = await supabase
        .from('courses')
        .select(`
          *,
          created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
        `)
        .order('created_at', { ascending: false });
      if (fbErr) throw new Error(cleanErrorMessage(fbErr, 'Failed to fetch courses'));
      return (fallbackData || []).map((c) => ({ ...c, student_count: 0 }));
    }

    return (data || []).map((c) => ({
      ...c,
      student_count: c.enrollments?.[0]?.count ?? 0,
    }));
  },

  async getCourseById(courseId) {
    if (!courseId || !isSupabaseConfigured || !supabase) return null;

    const { data, error } = await supabase
      .from('courses')
      .select(`
        *,
        created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio),
        enrollments:course_enrollments(count)
      `)
      .eq('id', courseId)
      .maybeSingle();

    if (error || !data) {
      const { data: fbData, error: fbErr } = await supabase
        .from('courses')
        .select(`
          *,
          created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
        `)
        .eq('id', courseId)
        .maybeSingle();
      if (fbErr || !fbData) return null;

      const { count: exactCount } = await supabase
        .from('course_enrollments')
        .select('*', { count: 'exact', head: true })
        .eq('course_id', courseId);

      return {
        ...fbData,
        student_count: typeof exactCount === 'number' ? exactCount : 0,
      };
    }

    const { count: exactCount } = await supabase
      .from('course_enrollments')
      .select('*', { count: 'exact', head: true })
      .eq('course_id', courseId);

    return {
      ...data,
      student_count: typeof exactCount === 'number' ? exactCount : (data.enrollments?.[0]?.count ?? 0),
    };
  },

  async createCourse(courseData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can create courses.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to create a course.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentUser?.id;

    const payload = {
      title: courseData.title.trim(),
      section: courseData.section?.trim() || '',
      subject: courseData.subject?.trim() || '',
      room: courseData.room?.trim() || '',
      description: courseData.description?.trim() || '',
      theme_color: courseData.theme_color || '#6366f1',
      banner_gradient: courseData.banner_gradient || 'from-indigo-600 to-purple-700',
      created_by: adminId,
    };

    const { data, error } = await supabase
      .from('courses')
      .insert(payload)
      .select(`
        *,
        created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
      `)
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to create course'));

    // Automatically generate first single-use invite code
    try {
      await supabase.rpc('generate_course_invite_code', { p_course_id: data.id });
    } catch {
      try {
        const newCode = `MAG-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        await supabase.from('course_invite_codes').insert({
          course_id: data.id,
          code: newCode,
          created_by: adminId,
          is_used: false,
        });
      } catch {
        // handled
      }
    }

    return {
      ...data,
      student_count: 0,
    };
  },

  async updateCourse(courseId, courseData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can update courses.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to update course.');
    }

    const updates = { updated_at: new Date().toISOString() };
    if (courseData.title !== undefined) updates.title = courseData.title.trim();
    if (courseData.section !== undefined) updates.section = courseData.section.trim();
    if (courseData.subject !== undefined) updates.subject = courseData.subject.trim();
    if (courseData.room !== undefined) updates.room = courseData.room.trim();
    if (courseData.description !== undefined) updates.description = courseData.description.trim();
    if (courseData.theme_color !== undefined) updates.theme_color = courseData.theme_color;
    if (courseData.banner_gradient !== undefined) updates.banner_gradient = courseData.banner_gradient;

    const { data, error } = await supabase
      .from('courses')
      .update(updates)
      .eq('id', courseId)
      .select(`
        *,
        created_by_profile:profiles!created_by(id, full_name, email, avatar_url, bio)
      `)
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update course'));
    return data;
  },

  async deleteCourse(courseId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can delete courses.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to delete course.');
    }

    // Call stored procedure or direct delete
    try {
      const { data, error } = await supabase.rpc('delete_course_by_admin', {
        p_course_id: courseId,
      });
      if (!error && (data?.success || data === true)) {
        return true;
      }
    } catch {
      // fallback to cascading cleanup
    }

    try {
      const { data: asgs } = await supabase.from('assignments').select('id').eq('course_id', courseId);
      const asgIds = (asgs || []).map((a) => a.id);
      if (asgIds.length > 0) {
        await supabase.from('submissions').delete().in('assignment_id', asgIds);
      }

      const { data: anns } = await supabase.from('announcements').select('id').eq('course_id', courseId);
      const annIds = (anns || []).map((a) => a.id);
      if (annIds.length > 0) {
        await supabase.from('comments').delete().in('announcement_id', annIds);
      }

      await supabase.from('course_enrollments').delete().eq('course_id', courseId);
      await supabase.from('course_invite_codes').delete().eq('course_id', courseId);
      await supabase.from('announcements').delete().eq('course_id', courseId);
      await supabase.from('assignments').delete().eq('course_id', courseId);
      await supabase.from('materials').delete().eq('course_id', courseId);
    } catch {
      // proceed to delete course
    }

    const { error: delErr } = await supabase.from('courses').delete().eq('id', courseId);
    if (delErr) throw new Error(cleanErrorMessage(delErr, 'Failed to delete course'));

    emitRealtimeEvent(REALTIME_EVENTS.COURSE_DELETED, { courseId });
    return true;
  },

  // -------------------------------------------------------------
  // SINGLE-USE INVITE CODES
  // -------------------------------------------------------------
  async getCourseInviteCodes(courseId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can view invite codes.');
    }

    if (!isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('course_invite_codes')
      .select(`
        *,
        used_by_profile:profiles!used_by(id, full_name, email)
      `)
      .eq('course_id', courseId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to fetch invite codes'));
    return data || [];
  },

  async generateInviteCode(courseId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can generate invite codes.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database server connection is required to generate invite code.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentUser?.id;

    try {
      const { data, error } = await supabase.rpc('generate_course_invite_code', {
        p_course_id: courseId,
      });
      if (!error && data?.code) {
        return data;
      }
    } catch {
      // fallback to direct insert
    }

    const newCode = `MAG-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const { data, error } = await supabase
      .from('course_invite_codes')
      .insert({
        course_id: courseId,
        code: newCode,
        created_by: adminId,
        is_used: false,
      })
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to generate invite code'));
    return data;
  },

  async redeemInviteCode(rawCode, currentUser) {
    const cleanCode = (rawCode || '').trim().toUpperCase();
    if (!cleanCode) {
      throw new Error('Please enter a valid invite code.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to join a course.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const effectiveUserId = authUser?.id || currentUser?.id;

    // 1. Try atomic PostgreSQL RPC with SELECT FOR UPDATE row-level lock
    try {
      const { data, error } = await supabase.rpc('redeem_course_invite', {
        p_code: cleanCode,
      });

      if (!error && data?.course_id) {
        const course = await this.getCourseById(data.course_id);
        return {
          ...data,
          success: true,
          course_id: data.course_id,
          title: data.course_title || course?.title,
          course_title: data.course_title || course?.title,
          course: course || { id: data.course_id, title: data.course_title || 'Course' },
        };
      }

      if (error && error.code !== 'PGRST202') {
        throw error;
      }
    } catch (rpcErr) {
      if (rpcErr.message && !rpcErr.message.includes('function') && !rpcErr.message.includes('does not exist')) {
        throw new Error(cleanErrorMessage(rpcErr, 'Failed to redeem invite code'));
      }
    }

    // 2. Direct database query fallback
    if (!effectiveUserId) {
      throw new Error('Authentication required to join course.');
    }

    const { data: inviteRecord, error: inviteErr } = await supabase
      .from('course_invite_codes')
      .select('id, course_id, is_used, used_by, expires_at')
      .eq('code', cleanCode)
      .maybeSingle();

    if (inviteErr || !inviteRecord) {
      throw new Error('Invalid invite code. No matching course found.');
    }

    if (inviteRecord.is_used) {
      throw new Error('This invite code has already been used and is no longer valid.');
    }

    if (inviteRecord.expires_at && new Date(inviteRecord.expires_at) < new Date()) {
      throw new Error('This invite code has expired.');
    }

    const { data: existingEnrollment } = await supabase
      .from('course_enrollments')
      .select('id')
      .eq('course_id', inviteRecord.course_id)
      .eq('student_id', effectiveUserId)
      .maybeSingle();

    if (existingEnrollment) {
      throw new Error('You are already enrolled in this course.');
    }

    await supabase
      .from('course_invite_codes')
      .update({
        is_used: true,
        used_by: effectiveUserId,
        used_at: new Date().toISOString(),
      })
      .eq('id', inviteRecord.id);

    await supabase
      .from('course_enrollments')
      .insert({
        course_id: inviteRecord.course_id,
        student_id: effectiveUserId,
        invite_code_id: inviteRecord.id,
      });

    const course = await this.getCourseById(inviteRecord.course_id);

    return {
      success: true,
      message: 'Successfully enrolled into course.',
      course_id: inviteRecord.course_id,
      title: course?.title || 'Course',
      course_title: course?.title || 'Course',
      course: course || { id: inviteRecord.course_id, title: 'Course' },
    };
  },

  // -------------------------------------------------------------
  // STUDENTS & ROSTER
  // -------------------------------------------------------------
  async getCourseStudents(courseId, currentUser = null) {
    if (!courseId || !isSupabaseConfigured || !supabase) return [];

    try {
      // 1. Try secure RPC get_course_students if available
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('get_course_students', {
          p_course_id: courseId,
        });
        if (!rpcErr && Array.isArray(rpcData)) {
          return rpcData.map((s) => {
            const studentObj = { ...s };
            if (currentUser && currentUser.role !== 'admin') {
              delete studentObj.email;
            }
            return studentObj;
          });
        }
      } catch {
        // fallback to direct query
      }

      // 2. Query course_enrollments
      const { data, error } = await supabase
        .from('course_enrollments')
        .select(`
          id,
          enrolled_at,
          student:profiles!student_id(id, full_name, email, avatar_url, bio, role)
        `)
        .eq('course_id', courseId)
        .order('enrolled_at', { ascending: true });

      if (error) return [];

      return (data || [])
        .filter((row) => Boolean(row.student))
        .map((row) => {
          const studentObj = {
            ...row.student,
            enrolled_at: row.enrolled_at,
            enrollment_id: row.id,
          };
          // Strict privacy rule: if viewer is student, hide student email
          if (currentUser && currentUser.role !== 'admin') {
            delete studentObj.email;
          }
          return studentObj;
        });
    } catch {
      return [];
    }
  },

  // Alias for getCourseStudents
  async getEnrolledStudents(courseId, currentUser = null) {
    return this.getCourseStudents(courseId, currentUser);
  },

  async addStudentByEmail(courseId, studentEmail, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can enroll students.');
    }

    const cleanEmail = (studentEmail || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Student email is required.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to enroll students.');
    }

    // 1. Fetch profile of student to enroll
    const { data: studentProfile, error: profileErr } = await supabase
      .from('profiles')
      .select('id, full_name, email, role')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (profileErr || !studentProfile) {
      throw new Error(`No registered student found with email: ${cleanEmail}`);
    }

    if (studentProfile.role === 'admin') {
      throw new Error('Cannot enroll an administrator as a student.');
    }

    // 2. Try RPC
    try {
      const { data, error } = await supabase.rpc('admin_enroll_student_by_email', {
        p_course_id: courseId,
        p_student_email: cleanEmail,
      });
      if (!error && data) {
        return {
          success: true,
          message: data.message || 'Student successfully enrolled.',
          student_name: studentProfile.full_name || data.student_name || cleanEmail,
          student_email: studentProfile.email || cleanEmail,
          student_id: studentProfile.id || data.student_id,
          ...data,
        };
      }
      if (error && error.code !== 'PGRST202') {
        throw error;
      }
    } catch (rpcErr) {
      if (rpcErr.message && !rpcErr.message.includes('function') && !rpcErr.message.includes('does not exist')) {
        throw new Error(cleanErrorMessage(rpcErr, 'Failed to enroll student'));
      }
    }

    // 3. Direct insert fallback
    const { data: existingEnrollment } = await supabase
      .from('course_enrollments')
      .select('id')
      .eq('course_id', courseId)
      .eq('student_id', studentProfile.id)
      .maybeSingle();

    if (existingEnrollment) {
      throw new Error('This student is already enrolled in this course.');
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('course_enrollments')
      .insert({
        course_id: courseId,
        student_id: studentProfile.id,
      })
      .select()
      .single();

    if (insertErr) {
      throw new Error(cleanErrorMessage(insertErr, 'Failed to enroll student'));
    }

    return {
      success: true,
      message: 'Student successfully enrolled.',
      student_name: studentProfile.full_name || cleanEmail,
      student_email: studentProfile.email,
      student_id: studentProfile.id,
      id: inserted.id,
    };
  },

  // Alias for addStudentByEmail
  async adminEnrollStudent(courseId, studentEmail, currentUser) {
    return this.addStudentByEmail(courseId, studentEmail, currentUser);
  },

  async removeStudent(courseId, studentId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can remove enrolled students.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to remove student.');
    }

    const { error } = await supabase
      .from('course_enrollments')
      .delete()
      .eq('course_id', courseId)
      .eq('student_id', studentId);

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to remove student from course'));
    return true;
  },

  // Alias for removeStudent
  async removeStudentFromCourse(courseId, studentId, currentUser) {
    return this.removeStudent(courseId, studentId, currentUser);
  },

  // -------------------------------------------------------------
  // ANNOUNCEMENTS
  // -------------------------------------------------------------
  async getAnnouncements(courseId) {
    if (!courseId || !isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('announcements')
      .select(`
        *,
        author:profiles!author_id(id, full_name, email, avatar_url, role),
        comments(id)
      `)
      .eq('course_id', courseId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to fetch announcements'));

    return (data || []).map((a) => ({
      ...a,
      comment_count: Array.isArray(a.comments) ? a.comments.length : 0,
    }));
  },

  async createAnnouncement(courseId, data, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can post announcements.');
    }

    const payloadAttachments = Array.isArray(data.attachments) ? data.attachments : [];
    const contentText = (data.content || '').replace(/\u200B/g, '').trim();
    const titleText = (data.title || '').trim() || null;

    if (!contentText && payloadAttachments.length === 0) {
      throw new Error('Announcement must contain either text or at least one attachment.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to create announcement.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const authorId = authUser?.id || currentUser?.id;

    // Use zero-width space if no text so that schemas with NOT NULL on content succeed
    const dbContent = contentText || (payloadAttachments.length > 0 ? '\u200B' : '');

    const payload = {
      course_id: courseId,
      author_id: authorId,
      title: titleText,
      content: dbContent,
      attachments: payloadAttachments,
    };

    const { data: record, error } = await supabase
      .from('announcements')
      .insert(payload)
      .select(`
        *,
        author:profiles!author_id(id, full_name, email, avatar_url, role)
      `)
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to post announcement'));

    const authorName = record?.author?.full_name || currentUser?.full_name || 'Admin';

    emitRealtimeEvent(REALTIME_EVENTS.ANNOUNCEMENT_CREATED, {
      courseId,
      announcementId: record?.id,
      announcement: record,
      authorId: record?.author_id || authorId,
      authorName,
      title: record?.title || null,
      content: record?.content || '',
    });

    return { ...record, comment_count: 0 };
  },

  async updateAnnouncement(announcementId, updateData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can edit announcements.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to update announcement.');
    }

    const payload = {
      updated_at: new Date().toISOString(),
    };

    if (updateData.title !== undefined) {
      payload.title = (updateData.title || '').trim() || null;
    }

    if (updateData.attachments !== undefined) {
      payload.attachments = Array.isArray(updateData.attachments) ? updateData.attachments : [];
    }

    if (updateData.content !== undefined) {
      const contentText = (updateData.content || '').replace(/\u200B/g, '').trim();
      const atts = payload.attachments !== undefined ? payload.attachments : [];
      payload.content = contentText || (atts.length > 0 ? '\u200B' : '');
    }

    const { data, error } = await supabase
      .from('announcements')
      .update(payload)
      .eq('id', announcementId)
      .select(`
        *,
        author:profiles!author_id(id, full_name, email, avatar_url, role)
      `)
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update announcement'));

    emitRealtimeEvent(REALTIME_EVENTS.ANNOUNCEMENT_UPDATED, {
      announcementId,
      announcement: data,
    });

    return data;
  },

  async deleteAnnouncement(announcementId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can delete announcements.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete announcement.');
    }

    try {
      await supabase.from('comments').delete().eq('announcement_id', announcementId);
    } catch {
      // cascade handles it
    }

    const { error } = await supabase
      .from('announcements')
      .delete()
      .eq('id', announcementId);

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to delete announcement'));

    emitRealtimeEvent(REALTIME_EVENTS.ANNOUNCEMENT_DELETED, { announcementId });
    return true;
  },

  // -------------------------------------------------------------
  // COMMENTS
  // -------------------------------------------------------------
  async getComments(announcementId, courseId) {
    if (!announcementId || !isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('comments')
      .select(`
        *,
        author:profiles!author_id(id, full_name, email, avatar_url, role)
      `)
      .eq('announcement_id', announcementId)
      .order('created_at', { ascending: true });

    if (error) return [];
    if (!courseId || !data?.some(row => !row.author)) return data || [];
    const roster = await api.getCourseStudents(courseId);
    const authors = new Map(roster.map(({ id, full_name, avatar_url }) =>
      [id, { id, full_name, avatar_url, role: 'student' }]));
    return data.map(row => ({ ...row, author: row.author || authors.get(row.author_id) }));

  },

  async createComment(announcementId, content, currentUser) {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      throw new Error('Comment content cannot be empty.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to add comments.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const authorId = authUser?.id || currentUser?.id;

    const payload = {
      announcement_id: announcementId,
      author_id: authorId,
      content: trimmed,
    };

    const { data, error } = await supabase
      .from('comments')
      .insert(payload)
      .select(`
        *,
        author:profiles!author_id(id, full_name, email, avatar_url, role)
      `)
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to post comment'));
    return data;
  },

  async deleteComment(commentId, currentUser) {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete comments.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const effectiveUserId = authUser?.id || currentUser?.id;
    const isAdmin = currentUser?.role === 'admin';

    const query = supabase.from('comments').delete().eq('id', commentId);
    if (!isAdmin && effectiveUserId) {
      query.eq('author_id', effectiveUserId);
    }

    const { error } = await query;
    if (error) throw new Error(cleanErrorMessage(error, 'Failed to delete comment'));
    return true;
  },

  // -------------------------------------------------------------
  // ASSIGNMENTS
  // -------------------------------------------------------------
  async getAssignments(courseId) {
    if (!courseId || !isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('assignments')
      .select('*')
      .eq('course_id', courseId)
      .order('due_date', { ascending: true });

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to fetch assignments'));
    return data || [];
  },

  async getAssignmentById(assignmentId) {
    if (!assignmentId || !isSupabaseConfigured || !supabase) return null;
    try {
      const { data, error } = await supabase
        .from('assignments')
        .select('*')
        .eq('id', assignmentId)
        .maybeSingle();
      if (error) return null;
      return data;
    } catch {
      return null;
    }
  },

  async createAssignment(courseId, assignmentData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can create coursework.');
    }

    if (!assignmentData.title?.trim()) {
      throw new Error('Assignment title is required.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to create coursework.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentUser?.id;

    const payload = {
      course_id: courseId,
      created_by: adminId,
      title: assignmentData.title.trim(),
      instructions: assignmentData.instructions?.trim() || '',
      topic: assignmentData.topic?.trim() || 'General',
      points: Number(assignmentData.points) >= 0 ? Number(assignmentData.points) : 100,
      due_date: assignmentData.due_date || null,
      attachments: Array.isArray(assignmentData.attachments) ? assignmentData.attachments : [],
    };

    const { data, error } = await supabase
      .from('assignments')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to create assignment'));

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_CREATED, {
      courseId,
      assignment: data,
    });

    return data;
  },

  async updateAssignment(assignmentId, updateData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can edit coursework.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to update assignment.');
    }

    const payload = {
      updated_at: new Date().toISOString(),
    };
    if (updateData.title !== undefined) payload.title = updateData.title.trim();
    if (updateData.instructions !== undefined) payload.instructions = updateData.instructions.trim();
    if (updateData.topic !== undefined) payload.topic = updateData.topic.trim();
    if (updateData.points !== undefined) payload.points = Number(updateData.points);
    if (updateData.due_date !== undefined) payload.due_date = updateData.due_date;
    if (updateData.attachments !== undefined) payload.attachments = updateData.attachments;

    const { data, error } = await supabase
      .from('assignments')
      .update(payload)
      .eq('id', assignmentId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update assignment'));

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_UPDATED, {
      assignmentId,
      assignment: data,
    });

    return data;
  },

  async deleteAssignment(assignmentId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can delete coursework.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete assignment.');
    }

    try {
      await supabase.from('submissions').delete().eq('assignment_id', assignmentId);
    } catch {
      // cascade handles it
    }

    const { error } = await supabase
      .from('assignments')
      .delete()
      .eq('id', assignmentId);

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to delete assignment'));

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_DELETED, { assignmentId });
    return true;
  },

  // -------------------------------------------------------------
  // STUDY MATERIALS
  // -------------------------------------------------------------
  async getMaterials(courseId) {
    if (!courseId || !isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('materials')
      .select('*')
      .eq('course_id', courseId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to fetch materials'));
    return data || [];
  },

  async createMaterial(courseId, materialData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can upload study materials.');
    }

    if (!materialData.title?.trim()) {
      throw new Error('Material title is required.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to upload materials.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentUser?.id;

    const payload = {
      course_id: courseId,
      created_by: adminId,
      title: materialData.title.trim(),
      description: materialData.description?.trim() || '',
      topic: materialData.topic?.trim() || 'General',
      links: Array.isArray(materialData.links) ? materialData.links : [],
    };

    const { data, error } = await supabase
      .from('materials')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to create material'));

    emitRealtimeEvent(REALTIME_EVENTS.MATERIAL_CREATED, {
      courseId,
      material: data,
    });

    return data;
  },

  async updateMaterial(materialId, updateData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can edit study materials.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to update materials.');
    }

    const payload = {};
    if (updateData.title !== undefined) payload.title = updateData.title.trim();
    if (updateData.description !== undefined) payload.description = updateData.description.trim();
    if (updateData.topic !== undefined) payload.topic = updateData.topic.trim();
    if (updateData.links !== undefined) payload.links = updateData.links;

    const { data, error } = await supabase
      .from('materials')
      .update(payload)
      .eq('id', materialId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update material'));

    emitRealtimeEvent(REALTIME_EVENTS.MATERIAL_UPDATED, {
      materialId,
      material: data,
    });

    return data;
  },

  async deleteMaterial(materialId, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can delete study materials.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete materials.');
    }

    const { error } = await supabase
      .from('materials')
      .delete()
      .eq('id', materialId);

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to delete material'));
    return true;
  },

  // -------------------------------------------------------------
  // STORAGE & ASSET MANAGEMENT
  // -------------------------------------------------------------
  detectFileType(file) {
    const ext = file.name ? file.name.split('.').pop().toLowerCase() : '';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext) || file.type?.startsWith('image/')) {
      return 'image';
    }
    if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext) || file.type?.startsWith('video/')) {
      return 'video';
    }
    return 'document';
  },

  fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
    });
  },

  async uploadMediaFile(file, folder = 'course-assets') {
    if (!file) throw new Error('No file provided for upload.');

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Storage service connection is required to upload files.');
    }

    const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const sanitizedName = file.name ? file.name.replace(/[^a-zA-Z0-9._-]/g, '_') : 'file';
    const filePath = `${folder}/${uniqueId}-${sanitizedName}`;

    const { data, error } = await supabase.storage
      .from('course-assets')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        // Preserve the browser's MIME type so documents serve with the correct
        // Content-Type (prevents download-as-octet-stream and preview issues).
        contentType: file.type || 'application/octet-stream',
      });

    if (error) throw new Error(cleanErrorMessage(error, 'File upload failed'));

    const { data: signedData, error: signedErr } = await supabase.storage
      .from('course-assets')
      .createSignedUrl(data.path, 60 * 60 * 24); // 24-hour signed URL

    if (signedErr) throw new Error(cleanErrorMessage(signedErr, 'Failed to generate signed file URL'));

    return {
      id: uniqueId,
      name: file.name,
      size: file.size,
      mime_type: file.type || 'application/octet-stream',
      type: this.detectFileType(file),
      bucket_path: data.path,
      url: signedData.signedUrl,
      is_private: true,
    };
  },

  async deleteMediaFile(bucketPath) {
    if (!isSupabaseConfigured || !supabase || !bucketPath) return false;
    try {
      const { error } = await supabase.storage.from('course-assets').remove([bucketPath]);
      return !error;
    } catch {
      return false;
    }
  },

  async getFileSignedUrl(bucketPath, expiresIn = 7200) {
    if (!bucketPath || !isSupabaseConfigured || !supabase) return null;

    const mintOnce = async () => {
      try {
        const { data, error } = await supabase.storage
          .from('course-assets')
          .createSignedUrl(bucketPath, expiresIn);
        if (!error && data?.signedUrl) {
          return data.signedUrl;
        }
        return null;
      } catch {
        return null;
      }
    };

    // First attempt: mint immediately.
    const signed = await mintOnce();
    if (signed) return signed;

    // Second attempt: the auth session may still be rehydrating (e.g. tokens
    // were just restored from the HttpOnly auth cookie after a page load).
    // Give it a short beat and ask supabase for the session before retrying.
    for (let attempt = 0; attempt < 3; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      try {
        await supabase.auth.getSession();
      } catch {
        // Session unavailable — still retry, a later attempt may succeed.
      }
      const retry = await mintOnce();
      if (retry) return retry;
    }
    return null;
  },

  async deleteAssignmentAttachment(assignmentId, attachmentIdOrUrl, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can remove coursework attachments.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete attachment.');
    }

    const { data: asg, error: fetchErr } = await supabase
      .from('assignments')
      .select('attachments')
      .eq('id', assignmentId)
      .single();

    if (fetchErr) throw fetchErr;

    const currentAttachments = Array.isArray(asg.attachments) ? asg.attachments : [];
    const toRemove = currentAttachments.find((a) => a.id === attachmentIdOrUrl || a.url === attachmentIdOrUrl);
    if (toRemove?.bucket_path) {
      await this.deleteMediaFile(toRemove.bucket_path);
    }

    const updatedList = currentAttachments.filter((a) => a.id !== attachmentIdOrUrl && a.url !== attachmentIdOrUrl);

    const { data, error } = await supabase
      .from('assignments')
      .update({ attachments: updatedList, updated_at: new Date().toISOString() })
      .eq('id', assignmentId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update assignment attachments'));
    return data;
  },

  async deleteMaterialAttachment(materialId, attachmentIdOrUrl, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can remove study material attachments.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to delete attachment.');
    }

    const { data: mat, error: fetchErr } = await supabase
      .from('materials')
      .select('links')
      .eq('id', materialId)
      .single();

    if (fetchErr) throw fetchErr;

    const currentLinks = Array.isArray(mat.links) ? mat.links : [];
    const toRemove = currentLinks.find((l) => l.id === attachmentIdOrUrl || l.url === attachmentIdOrUrl);
    if (toRemove?.bucket_path) {
      await this.deleteMediaFile(toRemove.bucket_path);
    }

    const updatedList = currentLinks.filter((l) => l.id !== attachmentIdOrUrl && l.url !== attachmentIdOrUrl);

    const { data, error } = await supabase
      .from('materials')
      .update({ links: updatedList })
      .eq('id', materialId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to update material links'));
    return data;
  },

  async addAssignmentAttachment(assignmentId, newAttachment, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can add coursework attachments.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to add attachment.');
    }

    const { data: asg, error: fetchErr } = await supabase
      .from('assignments')
      .select('attachments')
      .eq('id', assignmentId)
      .single();

    if (fetchErr) throw fetchErr;

    const current = Array.isArray(asg.attachments) ? asg.attachments : [];
    const additions = Array.isArray(newAttachment) ? newAttachment : [newAttachment];
    const updatedList = [...current, ...additions];

    const { data, error } = await supabase
      .from('assignments')
      .update({ attachments: updatedList, updated_at: new Date().toISOString() })
      .eq('id', assignmentId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to add assignment attachment'));
    return data;
  },

  async addMaterialAttachment(materialId, newAttachment, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can add study material attachments.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to add attachment.');
    }

    const { data: mat, error: fetchErr } = await supabase
      .from('materials')
      .select('links')
      .eq('id', materialId)
      .single();

    if (fetchErr) throw fetchErr;

    const current = Array.isArray(mat.links) ? mat.links : [];
    const additions = Array.isArray(newAttachment) ? newAttachment : [newAttachment];
    const updatedList = [...current, ...additions];

    const { data, error } = await supabase
      .from('materials')
      .update({ links: updatedList })
      .eq('id', materialId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to add material attachment'));
    return data;
  },

  // -------------------------------------------------------------
  // SUBMISSIONS & GRADING
  // -------------------------------------------------------------
  async getSubmissionsForAssignment(assignmentId) {
    if (!assignmentId || !isSupabaseConfigured || !supabase) return [];

    const { data, error } = await supabase
      .from('submissions')
      .select(`
        *,
        student:profiles!student_id(id, full_name, email, avatar_url)
      `)
      .eq('assignment_id', assignmentId)
      .order('submitted_at', { ascending: false });

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to fetch assignment submissions'));
    return data || [];
  },

  async getStudentSubmission(assignmentId, studentId) {
    if (!assignmentId || !studentId || !isSupabaseConfigured || !supabase) return null;

    try {
      const { data, error } = await supabase
        .from('submissions')
        .select('*')
        .eq('assignment_id', assignmentId)
        .eq('student_id', studentId)
        .maybeSingle();

      if (error) return null;
      return data;
    } catch {
      return null;
    }
  },

  async submitAssignment(assignmentId, data, currentUser) {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to submit coursework.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const studentId = authUser?.id || currentUser?.id;

    const payload = {
      assignment_id: assignmentId,
      student_id: studentId,
      content: data.content?.trim() || null,
      attachments: Array.isArray(data.attachments) ? data.attachments : [],
      status: 'submitted',
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: record, error } = await supabase
      .from('submissions')
      .upsert(payload, { onConflict: 'assignment_id,student_id' })
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to submit assignment'));

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_SUBMITTED, {
      assignmentId,
      studentId,
      submissionId: record.id,
      courseId: data.courseId,
    });

    return record;
  },

  async unsubmitAssignment(assignmentId, currentUser) {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to unsubmit assignment.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const studentId = authUser?.id || currentUser?.id;

    const { data, error } = await supabase
      .from('submissions')
      .update({
        status: 'unsubmitted',
        updated_at: new Date().toISOString(),
      })
      .eq('assignment_id', assignmentId)
      .eq('student_id', studentId)
      .select()
      .single();

    if (error) throw new Error(cleanErrorMessage(error, 'Failed to unsubmit assignment'));

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_UNSUBMITTED, {
      assignmentId,
      studentId,
    });

    return data;
  },

  async gradeSubmission(submissionId, gradeData, currentUser) {
    const isAdmin = await verifyAdmin(currentUser);
    if (!isAdmin) {
      throw new Error('Unauthorized: Only administrators can grade coursework submissions.');
    }

    const score = Number(gradeData.grade);
    if (!String(gradeData.grade ?? '').trim() || !Number.isFinite(score) || score < 0) {
      throw new Error('Please enter a valid non-negative grade score.');
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Database connection is required to grade submissions.');
    }

    const authUser = (await supabase.auth.getUser()).data?.user;
    const adminId = authUser?.id || currentUser?.id;

    // Attempt RPC first
    let result = null;
    try {
      const { data, error } = await supabase.rpc('grade_assignment_submission', {
        p_submission_id: submissionId,
        p_grade: score,
        p_feedback: gradeData.feedback?.trim() || null,
      });
      if (!error && (data?.submission_id || data?.id || data?.success)) {
        result = data;
      }
    } catch {
      // fallback to direct table update
    }

    if (!result) {
      const payload = {
        grade: score,
        feedback: gradeData.feedback?.trim() || null,
        status: 'graded',
        graded_at: new Date().toISOString(),
        graded_by: adminId,
        updated_at: new Date().toISOString(),
      };

      const { data: directData, error: directErr } = await supabase
        .from('submissions')
        .update(payload)
        .eq('id', submissionId)
        .select()
        .single();

      if (directErr) throw new Error(cleanErrorMessage(directErr, 'Failed to grade submission'));
      result = directData;
    }

    emitRealtimeEvent(REALTIME_EVENTS.ASSIGNMENT_GRADED, {
      submissionId,
      studentId: result.student_id || gradeData.studentId,
      assignmentId: result.assignment_id || gradeData.assignmentId,
      courseId: gradeData.courseId,
    });

    return result;
  },
};
