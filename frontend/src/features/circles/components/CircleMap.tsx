import { useEffect, useMemo, useRef, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { useGlidingMembers } from '../hooks/useGlidingMembers';
import { lastSeenLabel, regionFor } from '../services/circleRules';
import type { CircleMember } from '../types';

export interface CircleMapProps {
  /** Members with a position; others are left off. */
  members: readonly CircleMember[];
  style?: StyleProp<ViewStyle>;
}

/**
 * A Circle's members as pins on a react-native-maps map: Apple Maps on iPhone (no key needed), Google Maps on
 * Android (the key comes from app.config.js). The map opens on everyone; pins slide as positions arrive, and a tap
 * on a pin shows the name and when that person was last seen. The web app has no map (CircleMap.web.tsx) and shows
 * the list alone.
 */
export function CircleMap({ members, style }: CircleMapProps) {
  const located = useMemo(() => members.filter((member) => member.location !== null), [members]);
  // Where the map looks: worked out again only when someone appears or leaves, so pins moving don't yank it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const region = useMemo(() => regionFor(located), [located.length]);
  // The map takes its opening region once; later ones are flown to.
  const [openingRegion] = useState(region);
  const map = useRef<MapView>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return;
    }
    if (region) map.current?.animateToRegion(region);
  }, [region]);
  // Pins slide to each new position instead of jumping (live view sends one every few seconds).
  const shown = useGlidingMembers(located);

  return (
    <MapView ref={map} style={style} initialRegion={openingRegion ?? undefined}>
      {shown.map((member) =>
        member.location ? (
          <Marker
            key={member.userId}
            identifier={member.userId}
            coordinate={{ latitude: member.location.lat, longitude: member.location.lng }}
            title={member.you ? `${member.name} (you)` : member.name}
            description={lastSeenLabel(member.location.at)}
          />
        ) : null,
      )}
    </MapView>
  );
}
