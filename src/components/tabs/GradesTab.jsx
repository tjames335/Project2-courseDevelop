import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { Award, CheckCircle2, ArrowUpRight } from 'lucide-react';

export const GradesTab = ({ course, onOpenAssignment }) => {
  const { user, isAdmin } = useAuth();
  const [students, setStudents] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const courseId = course?.id;

  const loadGradebook = async () => {
    if (!courseId || !isAdmin) return;
    setFailed(false);
    try {
      if (students.length === 0 && assignments.length === 0) {
        setLoading(true);
      }
      const [stuData, asgData] = await Promise.all([
        api.getCourseStudents(courseId, user),
        api.getAssignments(courseId),
      ]);

      setStudents(stuData || []);
      setAssignments(asgData || []);

      // Load all submissions across all assignments
      const allSubs = [];
      for (const asg of asgData || []) {
        const subs = await api.getSubmissionsForAssignment(asg.id);
        allSubs.push(...(subs || []));
      }
      setSubmissions(allSubs);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (courseId) {
      loadGradebook();
    }
  }, [courseId, isAdmin]);

  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Gradebook is available to the course admin.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Course Gradebook</h2>
        <p className="text-xs text-slate-500">Overall class performance and assignment scores</p>
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-slate-400">Loading gradebook...</div>
      ) : failed ? (
        <div role="alert">Unable to load the gradebook. <button className="text-indigo-700 underline" onClick={loadGradebook}>Retry</button></div>
      ) : students.length === 0 || assignments.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <Award className="w-12 h-12 text-slate-300 mx-auto mb-2" />
          <h3 className="text-base font-bold text-slate-800">Gradebook Empty</h3>
          <p className="text-xs text-slate-400 mt-1">
            {assignments.length === 0
              ? 'Create your first assignment in the Classwork tab.'
              : 'Enroll students to see grade matrix.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="py-3 px-3 sm:px-4 font-bold text-slate-700 min-w-[140px] sm:min-w-[200px] sticky left-0 bg-slate-50 z-10">
                  Student Name
                </th>
                {assignments.map((asg) => (
                  <th
                    key={asg.id}
                    className="py-3 px-4 font-bold text-slate-700 min-w-[150px] sm:min-w-[160px] cursor-pointer hover:bg-slate-100 transition-colors"
                    onClick={() => onOpenAssignment(asg)}
                  >
                    <div className="flex items-center justify-between">
                      <span className="truncate">{asg.title}</span>
                      <ArrowUpRight className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                    <span className="text-[10px] text-slate-400 font-normal">
                      out of {asg.points} pts
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((student) => (
                <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-3 sm:px-4 sticky left-0 bg-white hover:bg-slate-50/70 transition-colors z-10 border-r border-slate-100 max-w-[140px] sm:max-w-none">
                    <div className="flex items-center space-x-2.5">
                      <img
                        src={
                          student.avatar_url ||
                          `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                            student.full_name
                          )}`
                        }
                        alt="student"
                        className="w-7 h-7 rounded-full object-cover"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block truncate">
                          {student.full_name}
                        </span>
                        <span className="text-[10px] text-slate-400 truncate block">
                          {student.email}
                        </span>
                      </div>
                    </div>
                  </td>

                  {assignments.map((asg) => {
                    const sub = submissions.find(
                      (s) => s.assignment_id === asg.id && s.student_id === student.id
                    );

                    return (
                      <td
                        key={asg.id}
                        className="py-3 px-4 cursor-pointer hover:bg-indigo-50/50 transition-colors"
                        onClick={() => onOpenAssignment(asg)}
                      >
                        {sub?.status === 'graded' ? (
                          <div className="font-bold text-indigo-700">
                            {sub.grade} <span className="text-[10px] text-slate-400 font-normal">/ {asg.points}</span>
                          </div>
                        ) : sub?.status === 'submitted' ? (
                          <span className="inline-flex items-center space-x-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-semibold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Turned In</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px] italic">Missing</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
