import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, dateTime, errorMessage, getData, roleLabels } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Alert, EmptyState, Loading, PageHeader } from '../components/Ui';
export default function Notifications() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/notifications')
      .then(response => setItems(getData(response) || []))
      .catch(requestError => setError(errorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading/>;

  const isAdmin = user?.role === 'ADMIN';
  return <>
    <PageHeader
      eyebrow="UPDATES"
      title="Notifications"
      description={isAdmin
        ? 'Notifications for contractors and officers at Levels 1, 2 and 3.'
        : 'Status changes and important grievance events.'}
    />
    {error && <Alert type="error">{error}</Alert>}
    <section className="panel notification-list">
      {items.length
        ? items.map(notification => (
          <div className="notification-item" key={notification.id}>
            <div className="notification-icon"><Bell size={18}/></div>
            <div>
              <b>{notification.message}</b>
              <p>{notification.event?.replaceAll('_', ' ')} · {notification.channel}</p>
              {isAdmin && notification.user && (
                <p>{roleLabels[notification.user.role]} · {notification.user.name} · {notification.user.email}</p>
              )}
              <small>{dateTime(notification.createdAt)}</small>
            </div>
            {notification.grievanceId && <Link to={`/grievances/${notification.grievanceId}`} className="text-link">View</Link>}
          </div>
        ))
        : <EmptyState title="You're all caught up" text="New grievance updates and escalation alerts will appear here."/>}
    </section>
  </>;
}
