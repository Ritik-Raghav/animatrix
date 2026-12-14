import { ProviderRequiredError, type StudioService } from "./studio-service";
import type { StudioOverview } from "./types";

/**
 * SAMPLE DATA. These are real videos and topics as of 4 December 2026, taken from
 * the video-studio status files, so the screen can be designed with real content. Nothing here
 * is fetched or saved; it is replaced by the projects API in milestone M3.
 */
export const SAMPLE_OVERVIEW: StudioOverview = {
  isSample: true,
  projects: [
    {
      id: "never-seen-the-present",
      title: "You've Never Seen the Present",
      step: "sound",
      status: "waiting",
      statusText: "Sound mix ready for your approval",
      runtime: "11:01",
      artwork: "present",
      updatedAt: "2026-12-04",
    },
    {
      id: "light-never-ages",
      title: "Light Never Ages",
      step: "publish",
      status: "waiting",
      statusText: "Publishing kit ready: pick a title and thumbnail",
      runtime: null,
      artwork: "light",
      updatedAt: "2026-12-03",
    },
    {
      id: "middle-of-everything",
      title: "The Middle of Everything",
      step: "publish",
      status: "ready",
      statusText: "4K final approved, ready to upload",
      runtime: null,
      artwork: "middle",
      updatedAt: "2026-11-30",
    },
    {
      id: "38-minute-tunnel",
      title: "The 38-Minute Tunnel",
      step: "retention",
      status: "published",
      statusText: "Published; retention review due",
      runtime: "10:46",
      artwork: "tunnel",
      updatedAt: "2026-11-28",
    },
  ],
  checkpoints: [
    {
      id: "c1",
      projectId: "light-never-ages",
      projectTitle: "Light Never Ages",
      step: "publish",
      action: "Pick a title and a thumbnail",
      since: "2026-12-03",
    },
    {
      id: "c2",
      projectId: "light-never-ages",
      projectTitle: "Light Never Ages",
      step: "publish",
      action: "Approve the three Shorts scripts",
      since: "2026-12-03",
    },
    {
      id: "c3",
      projectId: "never-seen-the-present",
      projectTitle: "You've Never Seen the Present",
      step: "sound",
      action: "Approve the sound mix",
      since: "2026-12-04",
    },
  ],
  queue: [
    {
      id: "sun-shouldnt-shine",
      title: "The Sun Shouldn't Be Shining",
      hook: "By the rules of ordinary physics, the Sun shouldn't be shining.",
      artwork: "sun",
    },
    {
      id: "moon-stealing-days",
      title: "The Moon Is Stealing Our Days",
      hook: "When dinosaurs walked the Earth, a year had three hundred and seventy-two days.",
      artwork: "moon",
    },
    {
      id: "absolute-zero",
      title: "Down to Absolute Zero",
      hook: "The coldest thing ever measured is on Earth: seventy billion times colder than deep space.",
      artwork: "cold",
    },
    {
      id: "older-than-the-sun",
      title: "You Are 13.8 Billion Years Old",
      hook: "Most of the atoms in your body are almost as old as the universe.",
      artwork: "atoms",
    },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Sound mix delivered with the full preview",
      kind: "delivered",
    },
    {
      id: "a2",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Animation batch 3 approved",
      kind: "approved",
    },
    {
      id: "a3",
      at: "2026-12-04",
      projectTitle: "You've Never Seen the Present",
      text: "Narration locked: 97 lines, 9:56",
      kind: "locked",
    },
    {
      id: "a4",
      at: "2026-12-03",
      projectTitle: "Light Never Ages",
      text: "Publishing kit delivered",
      kind: "delivered",
    },
    {
      id: "a5",
      at: "2026-12-03",
      projectTitle: "You've Never Seen the Present",
      text: "Script version 2 locked",
      kind: "locked",
    },
    {
      id: "a6",
      at: "2026-11-30",
      projectTitle: "The Middle of Everything",
      text: "4K final rendered and approved",
      kind: "rendered",
    },
  ],
  templates: [
    {
      id: "zoom",
      name: "Powers-of-ten zoom",
      description: "Dive through scales, each level drawn inside its parent",
    },
    {
      id: "counter",
      name: "Live counter",
      description: "A number that counts on the word that names it",
    },
    { id: "globe", name: "Globe dive", description: "Spin to a place and push in" },
    {
      id: "walk",
      name: "Character walk",
      description: "The shared human rig, with weight and follow-through",
    },
    {
      id: "compare",
      name: "Side by side",
      description: "Two quantities grow until the difference lands",
    },
    { id: "diagram", name: "Diagram build", description: "Parts appear one cue at a time" },
  ],
};

export const sampleStudioService: StudioService = {
  getOverview: () => Promise.resolve(SAMPLE_OVERVIEW),
  // No AI provider can be connected yet (milestone M2), so drafting honestly can't start.
  draft: () => Promise.reject(new ProviderRequiredError()),
};
