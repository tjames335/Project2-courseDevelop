import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { DashboardPage } from './pages/DashboardPage';
import { CourseDetailPage } from './pages/CourseDetailPage';
import { CreateCourseModal } from './components/CreateCourseModal';
import { JoinCourseModal } from './components/JoinCourseModal';
import { InviteCodeManagerModal } from './components/InviteCodeManagerModal';
import { AdminSettingsModal } from './components/AdminSettingsModal';
import { AuthModal } from './pages/AuthPage';
import { RealtimeNotificationToast } from './components/RealtimeNotificationToast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { api } from './lib/api';
import { subscribeToRealtime, REALTIME_EVENTS } from './lib/realtimeSync';

function AppContent() {
  const { user, loading: authLoading } = useAuth();
  const [selectedCourse, setSelectedCourse] = useState(null);

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [isAdminSettingsOpen, setIsAdminSettingsOpen] = useState(false);
  const [inviteModalCourse, setInviteModalCourse] = useState(null);

  // Listen for course deletion across windows/tabs
  useEffect(() => {
    const unsubscribe = subscribeToRealtime((eventObj) => {
      if (eventObj?.type === REALTIME_EVENTS.COURSE_DELETED) {
        if (selectedCourse && selectedCourse.id === eventObj.payload?.courseId) {
          setSelectedCourse(null);
          window.location.hash = '#/';
        }
      }
    });
    return () => unsubscribe();
  }, [selectedCourse]);

  useEffect(() => {
    if (!authLoading && !user) {
      setSelectedCourse(null);
      if (window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#') {
        window.location.hash = '#/';
      }
    }
  }, [user, authLoading]);

  // Synchronize hash routing: #/, #/course/:courseId, #/course/:courseId/assignment/:assignmentId
  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    const handleGlobalHashRoute = async () => {
      const hash = window.location.hash || '';
      const courseMatch = hash.match(/#\/course\/([^/]+)/);

      if (courseMatch) {
        const courseId = courseMatch[1];
        if (!selectedCourse || selectedCourse.id !== courseId) {
          try {
            const course = await api.getCourseById(courseId);
            if (!active || window.location.hash !== hash) return;
            if (course) {
              setSelectedCourse(course);
            } else {
              setSelectedCourse(null);
              window.location.hash = '#/';
            }
          } catch {
            if (!active || window.location.hash !== hash) return;
            setSelectedCourse(null);
            window.location.hash = '#/';
          }
        }
      } else if (!hash || hash === '#/' || hash === '#') {
        if (selectedCourse) {
          setSelectedCourse(null);
        }
      }
    };

    handleGlobalHashRoute();
    window.addEventListener('hashchange', handleGlobalHashRoute);
    return () => {
      active = false;
      window.removeEventListener('hashchange', handleGlobalHashRoute);
    };
  }, [selectedCourse, authLoading, user?.id]);

  const handleOpenAuth = (mode = 'login') => {
    setAuthMode(mode);
    setIsAuthOpen(true);
  };

  const handleCloseAuth = useCallback(() => {
    setIsAuthOpen(false);
  }, []);

  const handleSelectCourse = (course) => {
    if (!course) return;
    setSelectedCourse(course);
    window.location.hash = `#/course/${course.id}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToDashboard = () => {
    setSelectedCourse(null);
    window.location.hash = '#/';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCourseCreated = (newCourse) => {
    if (newCourse) {
      setSelectedCourse(newCourse);
      window.location.hash = `#/course/${newCourse.id}`;
    }
  };

  const handleCourseJoined = async (courseId) => {
    const course = await api.getCourseById(courseId);
    if (course) {
      setSelectedCourse(course);
      window.location.hash = `#/course/${course.id}`;
    }
  };

  const handleDeleteCourseFromDetail = async (courseId) => {
    await api.deleteCourse(courseId, user);
    setSelectedCourse(null);
    window.location.hash = '#/';
  };

  return (
    <div className="min-h-screen flex flex-col app-shell font-sans">
      {/* Global Real-time Notification Toasts */}
      {user && <RealtimeNotificationToast key={user.id} />}

      {/* Top Navigation */}
      <Navbar
        onOpenCreateCourse={() => setIsCreateOpen(true)}
        onOpenJoinCourse={() => setIsJoinOpen(true)}
        onOpenAuth={handleOpenAuth}
        onOpenAdminSettings={() => setIsAdminSettingsOpen(true)}
        currentView={selectedCourse ? 'course' : 'dashboard'}
        onNavigateHome={handleBackToDashboard}
      />

      {/* Main Container */}
      <div className="flex-1 flex flex-col [&>*]:w-full">
        {selectedCourse ? (
          <CourseDetailPage
            key={selectedCourse.id}
            course={selectedCourse}
            onBack={handleBackToDashboard}
            onDeleteCourse={handleDeleteCourseFromDetail}
          />
        ) : (
          <DashboardPage
            key={user?.id}
            onSelectCourse={handleSelectCourse}
            onOpenCreateCourse={() => setIsCreateOpen(true)}
            onOpenJoinCourse={() => setIsJoinOpen(true)}
            onOpenInviteCodes={(course) => setInviteModalCourse(course)}
            onOpenAuth={handleOpenAuth}
          />
        )}
      </div>

      {/* Footer */}
      <footer className="site-footer">
        <span>Magnenta Classroom</span>
        <span>© {new Date().getFullYear()} Magnenta</span>
      </footer>

      {/* Global Modals */}
      <CreateCourseModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCourseCreated={handleCourseCreated}
      />

      <JoinCourseModal
        isOpen={isJoinOpen}
        onClose={() => setIsJoinOpen(false)}
        onCourseJoined={handleCourseJoined}
      />

      <InviteCodeManagerModal
        isOpen={Boolean(inviteModalCourse)}
        onClose={() => setInviteModalCourse(null)}
        course={inviteModalCourse}
      />

      <AuthModal
        isOpen={isAuthOpen}
        initialMode={authMode}
        onClose={handleCloseAuth}
      />

      <AdminSettingsModal
        isOpen={isAdminSettingsOpen}
        onClose={() => setIsAdminSettingsOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
