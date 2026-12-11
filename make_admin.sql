-- =====================================================================
-- CITYMASH - تبدیل یک کاربر به مدیر
-- 1) اول در Supabase > Authentication > Users کاربر مدیر را بسازید.
-- 2) در خط زیر، عبارت YOUR_EMAIL@example.com را با ایمیل همان کاربر
--    (با حروف کوچک انگلیسی) عوض کنید و Run بزنید.
-- =====================================================================

insert into public.admins (user_id)
select id from auth.users
where lower(email) = lower('YOUR_EMAIL@example.com')
on conflict (user_id) do nothing;

-- بررسی: باید یک ردیف نمایش دهد. اگر خالی بود، ایمیل را اشتباه نوشته‌اید.
select a.user_id, u.email
from public.admins a
join auth.users u on u.id = a.user_id;
