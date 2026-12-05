/** 新邮件桌面 / 手机通知（页面在后台时）。偏好存在本机，权限由浏览器管理 */
const KEY = 'cm.notify';

export const notifySupported = () => typeof Notification !== 'undefined';

export function notifyEnabled(): boolean {
  return notifySupported() && localStorage.getItem(KEY) === 'on' && Notification.permission === 'granted';
}

/** 打开通知：需要浏览器授权，拒绝时返回 false */
export async function enableNotify(): Promise<boolean> {
  if (!notifySupported()) return false;
  const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (p !== 'granted') return false;
  localStorage.setItem(KEY, 'on');
  return true;
}

export function disableNotify() {
  localStorage.setItem(KEY, 'off');
}

export async function showNewMail(count: number, appName: string) {
  if (!notifyEnabled()) return;
  const title = `${appName}：${count} 封新邮件`;
  const opts: NotificationOptions = { body: '点击查看收件箱', icon: '/icon-192.png', tag: 'cm-new-mail', data: { url: '/#/mail/inbox' } };
  // 安卓 Chrome 只能通过 service worker 弹通知
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (reg) return reg.showNotification(title, opts);
  new Notification(title, opts);
}
