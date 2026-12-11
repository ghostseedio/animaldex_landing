"use client";

import {useEffect, useState} from "react";

/**
 * The Discover feed's one sound setting ("Tap for sound" / "Sound on"), shared by every feed video: the timeline cards
 * and the Ark moment clips (owner 12-11: the clips have real sound and follow the same setting). iOS keeps it on the
 * playback coordinator, Android on the Discover screen.
 */
export const FEED_VIDEO_SOUND_EVENT = "animaldex-feed-video-sound";
let feedVideoSoundEnabled = false;

export function getFeedVideoSoundEnabled() {
  return feedVideoSoundEnabled;
}

export function setFeedVideoSoundEnabled(enabled: boolean) {
  feedVideoSoundEnabled = enabled;
  window.dispatchEvent(new CustomEvent(FEED_VIDEO_SOUND_EVENT, {detail: {enabled}}));
}

export function useFeedVideoSoundEnabled() {
  const [enabled, setEnabled] = useState(feedVideoSoundEnabled);

  useEffect(() => {
    const onChange = (event: Event) => {
      setEnabled(Boolean((event as CustomEvent<{enabled?: boolean}>).detail?.enabled));
    };
    // (A change made before this mounted.)
    setEnabled(feedVideoSoundEnabled);
    window.addEventListener(FEED_VIDEO_SOUND_EVENT, onChange);
    return () => window.removeEventListener(FEED_VIDEO_SOUND_EVENT, onChange);
  }, []);

  return enabled;
}
