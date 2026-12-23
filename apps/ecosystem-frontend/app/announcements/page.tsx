import AnnouncementFeed from '../../components/AnnouncementFeed';

export default function Announcements() {
  return (
    <>
      <div className="gx-hero"><h2>Announcements</h2><p>Church notices from the offices that serve you.</p></div>
      <AnnouncementFeed />
    </>
  );
}