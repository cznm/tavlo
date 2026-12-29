import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, MessageCircle, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function BottomNav() {
  const { user, requireAuth } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleProtectedNav = (e: React.MouseEvent, path: string, reason: string) => {
    if (!user) {
      e.preventDefault();
      if (requireAuth(reason)) {
        navigate(path);
      }
    }
  };

  const isMessagesActive = location.pathname.startsWith('/messages');
  const isProfileActive = location.pathname === '/profile';
  const isChatThread = /^\/messages\/.+/.test(location.pathname);
  if (isChatThread) return null;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/80 bg-[#09090b]/90 backdrop-blur-md pb-safe"
    >
      <div className="mx-auto grid h-14 max-w-[600px] grid-cols-3 items-center px-2">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 transition ${
              isActive ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Home className="h-5 w-5" strokeWidth={isActive ? 2.25 : 1.75} />
              <span className="text-[10px] font-medium">Home</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/messages"
          onClick={(e) => handleProtectedNav(e, '/messages', 'Log in to view and send direct messages.')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 transition ${
            isMessagesActive ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <MessageCircle className="h-5 w-5" strokeWidth={isMessagesActive ? 2.25 : 1.75} />
          <span className="text-[10px] font-medium">Messages</span>
        </NavLink>

        <NavLink
          to="/profile"
          onClick={(e) => handleProtectedNav(e, '/profile', 'Log in to view and edit your profile.')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 transition ${
            isProfileActive ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <User className="h-5 w-5" strokeWidth={isProfileActive ? 2.25 : 1.75} />
          <span className="text-[10px] font-medium">My Profile</span>
        </NavLink>
      </div>
    </nav>
  );
}
