// ============================================================
//  Prep Tracker – settings
//  Fill in the two Supabase values to go live.
//  Leave them empty to run the app in DEMO mode (fake data).
// ============================================================
window.PREP_CONFIG = {
  // Supabase → Project Settings → API Keys
  SUPABASE_URL: 'https://qhsujlldjfbfjepibnpq.supabase.co',      // e.g. 'https://abcdefgh.supabase.co'
  SUPABASE_ANON_KEY: 'sb_publishable_cEiT8Rpsdk9NOaeRYMUqxw_vkFcNwj8',  // the "anon" / "publishable" key ONLY. Never the service_role / secret key.

  KITCHEN_NAME: 'Bella&Bona Munich',

  // Extra sections, switched on when you want them
  FEATURES: { repeating: false, catering: true },

  // The work day starts at this hour. A task ticked at 02:00 still belongs to the previous day.
  DAY_START_HOUR: 4,

  // Days with prep (0 = Sunday … 6 = Saturday). Used as "Prep days" tag for repeating tasks.
  PREP_DAYS: [0, 1, 2, 3, 4, 5],

  // Reminder banner + phone notification this many minutes before "ready by".
  REMIND_MINUTES: 15,

  // Seconds the "Undo" button stays after finishing a task.
  UNDO_SECONDS: 8,

  // Days when dressings go out to customers – the app asks for the real consumption of these days.
  DELIVERY_DAYS: [1, 2, 3, 4, 5],

  // Phone notifications with the app closed: public key from tools/make-push-keys.html
  PUSH_PUBLIC_KEY: '',

  // Send finished dressing cups to the Notion "Dressing Stock Log" (needs the notion-dressings function).
  NOTION_SYNC: false
};
