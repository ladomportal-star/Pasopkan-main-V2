import { Link, useLocation } from 'react-router-dom';
import { LaoEvent, eventPath } from '../data/events';

/**
 * An event's title as a real link, so search engines can follow it and visitors can open it in a
 * new tab. The link stretches over the whole card it is in (the card must be `relative`), so a
 * press anywhere on the card opens the event.
 */
export default function EventTitleLink({ event }: { event: LaoEvent }) {
  const location = useLocation();
  return (
    <Link
      to={eventPath(event)}
      state={{ from: location.pathname + location.search, event }}
      className="outline-none after:absolute after:inset-0 after:z-10 after:rounded-2xl after:content-[''] sm:after:rounded-[2rem] focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-adv-orange"
    >
      {event.title}
    </Link>
  );
}
