import MeetingRoom from '../../components/MeetingRoom';

export const metadata = {
  title: 'Live class',
};

/**
 * /meetings/[meetingId]
 * Server component shell; everything Zoom-related runs client-side inside <MeetingRoom>.
 */
export default function MeetingPage({ params }) {
  const meetingId = decodeURIComponent(params.meetingId).replace(/[\s-]/g, '');
  return <MeetingRoom meetingId={meetingId} />;
}
