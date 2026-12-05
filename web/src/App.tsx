import { Menu as MenuIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import Composer from './components/Composer';
import Sidebar from './components/Sidebar';
import { Spinner } from './components/ui';
import { navigate, useRoute } from './lib/router';
import { useApp } from './lib/store';
import Contacts from './pages/Contacts';
import Drive from './pages/Drive';
import Login from './pages/Login';
import MailPage from './pages/Mail';
import Settings from './pages/Settings';
import { useTheme } from './lib/theme';
import type { Folder } from './lib/types';
import { syncWallpaper, useWallpaper, wallpaperCss } from './lib/wallpaper';

const FOLDERS: Folder[] = ['inbox', 'sent', 'starred', 'drafts', 'archive', 'spam', 'trash'];

export default function App() {
  const { user, ready, compose } = useApp();
  const route = useRoute();
  const [navOpen, setNavOpen] = useState(false);
  const wallpaper = useWallpaper();
  const { resolved } = useTheme();
  const wpCss = wallpaperCss(wallpaper);

  useEffect(() => {
    if (user) syncWallpaper();
  }, [user?.id]);

  useEffect(() => {
    if (user && route.length === 0) navigate('mail/inbox');
  }, [user, route.length]);
  useEffect(() => setNavOpen(false), [route.join('/')]);

  if (!ready)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={22} />
      </div>
    );
  if (!user) return <Login />;

  const [section, sub, extra] = route;
  let page;
  if (section === 'contacts') page = <Contacts />;
  else if (section === 'drive') page = <Drive />;
  else if (section === 'settings') page = <Settings tab={sub || 'general'} />;
  else {
    const folder = (FOLDERS.includes(sub as Folder) || sub?.startsWith('label:') ? sub : 'inbox') as Folder;
    page = <MailPage folder={folder} threadId={extra || null} />;
  }

  return (
    <div
      className={`flex h-full overflow-hidden bg-bg ${wpCss ? 'has-wallpaper' : ''}`}
      style={
        wpCss
          ? {
              background: wpCss,
              backgroundAttachment: 'fixed',
              // 遮罩：深色模式压暗、浅色模式提亮，保证文字可读（inset 阴影画在背景之上、内容之下）
              boxShadow: `inset 0 0 0 100vmax ${resolved === 'dark' ? `rgba(0,0,0,${wallpaper.dim / 100})` : `rgba(255,255,255,${wallpaper.dim / 100})`}`,
            }
          : undefined
      }
    >
      <div className={`fixed inset-y-0 left-0 z-40 w-[248px] transition-transform md:static md:translate-x-0 ${navOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <Sidebar route={route} />
      </div>
      {navOpen && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setNavOpen(false)} />}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {/* 手机上打开邮件时左上角是「返回列表」，不再叠一个菜单按钮 */}
        {!(section === 'mail' && extra) && (
          <button className="icon-btn absolute left-2 top-2.5 z-20 md:hidden" onClick={() => setNavOpen(true)} aria-label="打开侧边栏">
            <MenuIcon size={18} />
          </button>
        )}
        {page}
      </main>
      {compose && <Composer key={compose.draftId || 'new'} init={compose} />}
    </div>
  );
}
