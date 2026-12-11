/*
  تنظیمات اتصال به Supabase.
  فقط این دو مقدار را عوض کنید (داخل گیومه‌ها):

  - SUPABASE_URL:      در Supabase > Project Settings > API  ->  Project URL
  - SUPABASE_ANON_KEY: همان‌جا  ->  anon public (یا publishable) key

  هشدار: هرگز کلید service_role یا secret را اینجا نگذارید.
  کلید anon عمومی است و طراحی شده تا در سایت قرار بگیرد؛ امنیت داده‌ها
  با Row Level Security در دیتابیس تأمین می‌شود.
*/
window.CITYMASH_CONFIG = {
  SUPABASE_URL: "PASTE_SUPABASE_URL_HERE",
  SUPABASE_ANON_KEY: "PASTE_SUPABASE_ANON_KEY_HERE"
};
