(() => {
  const REPO = 'Starmanfromskies/Lucid'
  const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=8`
  const STORAGE_KEY = 'lucid.site.lang'

  // Baked-in snapshot so downloads work immediately even if GitHub API is unreachable or rate-limited.
  const FALLBACK_RELEASES = [
    {
      tag_name: 'v1.0.23',
      published_at: '2026-12-14T21:21:09Z',
      html_url: `https://github.com/${REPO}/releases/tag/v1.0.23`,
      assets: [
        {
          name: 'Lucid-Setup-1.0.23.exe',
          size: 146405704,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.23/Lucid-Setup-1.0.23.exe`,
        },
        {
          name: 'Lucid-Update-1.0.23.exe',
          size: 24628224,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.23/Lucid-Update-1.0.23.exe`,
        },
        {
          name: 'Lucid-Setup-1.0.23.exe.blockmap',
          size: 152708,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.23/Lucid-Setup-1.0.23.exe.blockmap`,
        },
      ],
    },
    {
      tag_name: 'v1.0.22',
      published_at: '2026-12-14T20:31:45Z',
      html_url: `https://github.com/${REPO}/releases/tag/v1.0.22`,
      assets: [
        {
          name: 'Lucid-Setup-1.0.22.exe',
          size: 146404537,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.22/Lucid-Setup-1.0.22.exe`,
        },
        {
          name: 'Lucid-Update-1.0.22.exe',
          size: 24785408,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.22/Lucid-Update-1.0.22.exe`,
        },
        {
          name: 'Lucid-1.0.22-linux-amd64.deb',
          size: 127181728,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.22/Lucid-1.0.22-linux-amd64.deb`,
        },
        {
          name: 'Lucid-1.0.22-linux-x86_64.AppImage',
          size: 154688238,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.22/Lucid-1.0.22-linux-x86_64.AppImage`,
        },
        {
          name: 'Lucid-1.0.22-linux-SHA256SUMS.txt',
          size: 196,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.22/Lucid-1.0.22-linux-SHA256SUMS.txt`,
        },
      ],
    },
    {
      tag_name: 'v1.0.21',
      published_at: '2026-12-14T19:23:04Z',
      html_url: `https://github.com/${REPO}/releases/tag/v1.0.21`,
      assets: [
        {
          name: 'Lucid-Setup-1.0.21.exe',
          size: 146402389,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.21/Lucid-Setup-1.0.21.exe`,
        },
        {
          name: 'Lucid-Update-1.0.21.exe',
          size: 25464320,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.21/Lucid-Update-1.0.21.exe`,
        },
        {
          name: 'Lucid-1.0.21-linux-amd64.deb',
          size: 127179712,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.21/Lucid-1.0.21-linux-amd64.deb`,
        },
        {
          name: 'Lucid-1.0.21-linux-x86_64.AppImage',
          size: 154700027,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.21/Lucid-1.0.21-linux-x86_64.AppImage`,
        },
      ],
    },
    {
      tag_name: 'v1.0.20',
      published_at: '2026-12-14T17:55:17Z',
      html_url: `https://github.com/${REPO}/releases/tag/v1.0.20`,
      assets: [
        {
          name: 'Lucid-Setup-1.0.20.exe',
          size: 146398468,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.20/Lucid-Setup-1.0.20.exe`,
        },
        {
          name: 'Lucid-Update-1.0.20.exe',
          size: 25460224,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.20/Lucid-Update-1.0.20.exe`,
        },
        {
          name: 'Lucid-1.0.20-linux-amd64.deb',
          size: 127175468,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.20/Lucid-1.0.20-linux-amd64.deb`,
        },
        {
          name: 'Lucid-1.0.20-linux-x86_64.AppImage',
          size: 154700711,
          browser_download_url: `https://github.com/${REPO}/releases/download/v1.0.20/Lucid-1.0.20-linux-x86_64.AppImage`,
        },
      ],
    },
  ]

  const I18N = {
    fa: {
      pageTitle: 'لوسید — ویس شفاف، استریم روان و چت خصوصی برای دوستان',
      pageDesc:
        'لوسید (Lucid) یک اپلیکیشن دسکتاپ سریع و اختصاصی برای مکالمه صوتی با حذف نویز هوش مصنوعی، استریم صفحه تا 4K/60FPS، چت و انتقال فایل تا ۱ گیگابایت روی ویندوز و لینوکس است.',
      'nav.features': 'امکانات',
      'nav.download': 'دانلود',
      'nav.versions': 'نسخه‌ها',
      'nav.faq': 'سوالات متداول',
      'nav.github': 'گیت‌هاب',
      'nav.cta': 'دانلود لوسید',
      'hero.title': 'صدای شفاف، استریم روان، ساخته شده برای دورهمی دوستان',
      'hero.subtitle':
        'لوسید یک اپلیکیشن دسکتاپ سبک و اختصاصی برای ویس، ویدیو، اسکرین‌شیر تا 4K و چت خصوصی است — با حذف نویز عصبی روی سیستم شما، مسیریابی هوشمند رله و بدون نیاز به اشتراک پولی.',
      'hero.primaryWin': 'دانلود برای ویندوز (x64)',
      'hero.primaryLinux': 'دانلود برای لینوکس (.deb)',
      'hero.secondaryCta': 'همه نسخه‌ها و لینوکس',
      'hero.secondaryWin': 'همه نسخه‌ها و ویندوز',
      'hero.metaTrust': 'آپدیت درون‌برنامه‌ای امضاشده با Ed25519',
      'demo.label': 'فیلتر نویز میکروفون:',
      'demo.rnnoise': 'حذف نویز متعادل و کم‌مصرف در ۴۸ کیلوهرتز روی سیستم شما',
      'demo.gtcrn': 'جداسازی عصبی صدا برای محیط‌های پرنویز و کیبورد مکانیکی',
      'demo.dfn3': 'مدل تمام‌باند DeepFilterNet 3 (۴۸ کیلوهرتز) + حذف اکوی Chrome-wide',
      'stats.audio': 'پردازش صدای عصبی + حذف اکو',
      'stats.stream': 'استریم صفحه تا ۶۴ مگابیت‌برثانیه',
      'stats.files': 'ارسال فایل استریم‌شده بدون محدودیت',
      'stats.free': 'همه قابلیت‌ها، فریم‌ها و کیفیت‌ها رایگان',
      'download.kicker': 'دریافت مستقیم',
      'download.title': 'دانلود لوسید برای دسکتاپ',
      'download.subtitle':
        'آخرین نسخه‌های رسمی مستقیم از GitHub Releases بارگذاری می‌شوند. همه آپدیت‌های بعدی درون خود برنامه به‌صورت خودکار و کم‌حجم نصب می‌شوند.',
      'download.recommended': 'پیشنهادی برای سیستم شما',
      'download.win.title': 'ویندوز ۱۰ و ۱۱ (x64)',
      'download.win.desc':
        'نصب سریع تک‌کلیک بدون نیاز به دسترسی ادمین. شامل استریم صدای سیستم بدون بک خوردن صدای کال، تشخیص محلی بازی‌ها و آیکون زنده Clearwave در تسک‌بار.',
      'download.win.full': 'دانلود فایل نصب کامل (.exe)',
      'download.win.compact': 'آپدیتر کم‌حجم (برای کاربران فعلی)',
      'download.win.note1': 'پروفایل و تنظیمات نسخه‌های قبلی Driftcall / Lucid حفظ می‌شود.',
      'download.win.note2': 'آپدیت‌های بعدی با امضای Ed25519 مستقیم از نوار بالای برنامه نصب می‌شوند.',
      'download.linux.title': 'لینوکس (x64)',
      'download.linux.desc':
        'یکپارچه‌سازی کامل با دسکتاپ لینوکس، XDG autostart، Keyring امن، اسکرین‌شیر با PipeWire/Wayland و آپدیت درون‌برنامه‌ای امضاشده.',
      'download.linux.deb': 'بسته Debian / Ubuntu (.deb)',
      'download.linux.appimage': 'فایل مستقل AppImage',
      'download.copy': 'کپی',
      'download.copied': 'کپی شد!',
      'download.linux.note': 'امضای ناشر و هش SHA-256 پیش از نصب بررسی می‌شود.',
      'features.kicker': 'امکانات کلیدی',
      'features.title': 'ساخته‌شده برای کیفیت، سرعت و آرامش در تماس',
      'features.subtitle': 'بدون شلوغی اضافه، بدون تبلیغات و بدون قفل کردن کیفیت پشت اشتراک‌های ماهانه.',
      'features.f1.title': 'حذف نویز هوش مصنوعی و اکوی واقعی روی سیستم شما',
      'features.f1.desc':
        'بین RNNoise، GTCRN، DeepFilterNet 3 (تمام‌باند ۴۸ کیلوهرتز) یا فیلتر سیستمی انتخاب کنید. اکولایزر شنیداری (Clarity و Studio) فقط روی صدای دیگران اعمال می‌شود و صدای میکروفون شما همیشه شفاف و بدون اکو می‌ماند.',
      'features.f2.title': 'اسکرین‌شیر تا 4K و 60 FPS',
      'features.f2.desc':
        'پروفایل‌های Sharp HD (1080p/60fps/16Mbps)، Smooth، Data Saver و High Detail تا 2160p و ۶۴ مگابیت‌برثانیه، همراه با نمایشگر زنده رزولوشن، فریم‌ریت و بیت‌ریت.',
      'features.f3.title': 'مسیریابی هوشمند و رله ضداختلال',
      'features.f3.desc':
        'پیش از ورود، مسیر مستقیم و گیت‌وی‌های تاییدشده را می‌سنجد و پایدارترین مسیر با کمترین پینگ را انتخاب می‌کند — حتی اگر شرکت‌کنندگان با مسیرهای متفاوت به یک اتاق مشترک وصل شوند.',
      'features.f4.title': 'پروفایل، فریم و افکت بدون پرداخت',
      'features.f4.desc':
        '۳۰ بنر متحرک، ۵۰ فریم آواتار، ۳۴ افکت، ۲۴ تم، ۳۲۰ استیکر، ۴۰ گیف آماده، جستجوی Tenor، Soundboard و تار کردن پس‌زمینه وب‌کم — همه رایگان و قابل استفاده در پروفایل کلی یا هر سرور.',
      'features.f5.title': 'چت سریع و فایل تا ۱ گیگابایت',
      'features.f5.desc':
        'کانال‌های متنی و پیام خصوصی، ریپلای، جستجو، پین، ری‌اکشن‌های متحرک و ارسال فایل‌های سنگین تا ۱ GB با انتقال استریم‌شده و پیش‌نمایش رسانه تا ۸ مگابایت.',
      'features.f6.title': 'امنیت و آپدیت امضاشده',
      'features.f6.desc':
        'اتصال با TLS Pinning مستقیم تا هسته اصلی، آپدیت‌های دیفرانسیل کم‌حجم با تایید امضای Ed25519 و تشخیص بازی‌های در حال اجرا به‌صورت کاملاً محلی بدون ارسال مسیر فایل‌ها.',
      'start.kicker': 'شروع سریع',
      'start.title': 'در کمتر از یک دقیقه وارد ویس شوید',
      'start.s1.title': 'دانلود و نصب',
      'start.s1.desc':
        'فایل نصب ویندوز یا بسته لینوکس را دانلود و اجرا کنید. روی ویندوز با یک کلیک بدون نیاز به تنظیم اضافه نصب می‌شود.',
      'start.s2.title': 'ساخت حساب با کد دعوت',
      'start.s2.desc':
        'گزینه Create account را بزنید و کد دعوتی که از دوستانتان گرفته‌اید وارد کنید تا مستقیم عضو سرور شوید.',
      'start.s3.title': 'ورود به ویس و استریم',
      'start.s3.desc':
        'وارد Lounge شوید، میکروفون را با تست زنده تنظیم کنید و صفحه یا وب‌کم خود را با کیفیت بالا به اشتراک بگذارید.',
      'versions.kicker': 'آرشیو رسمی',
      'versions.title': 'نسخه‌ها و فایل‌های انتشار',
      'versions.allLink': 'مشاهده همه در GitHub ↗',
      'versions.loading': 'در حال دریافت آخرین نسخه‌ها از GitHub...',
      'versions.live': 'به‌روزشده به‌صورت زنده از GitHub Releases',
      'versions.cached': 'نمایش آخرین نسخه‌های ثبت‌شده (برای کل آرشیو GitHub را ببینید)',
      'versions.latestBadge': 'جدیدترین',
      'faq.kicker': 'پاسخ به سوالات رایج',
      'faq.title': 'سوالات متداول',
      'faq.q1.q': 'چرا ویندوز هنگام اجرای فایل نصب هشدار SmartScreen نشان می‌دهد؟',
      'faq.q1.a':
        'نسخه ویندوز لوسید گواهی تجاری Authenticode ندارد؛ روی «More info» و سپس «Run anyway» کلیک کنید. آپدیت‌های درون‌برنامه‌ای لوسید به‌طور جداگانه با کلید Ed25519 و هش SHA-256 بررسی و تایید می‌شوند.',
      'faq.q2.q': 'فرق فایل نصب کامل (Setup) با فایل آپدیت (Update) در ویندوز چیست؟',
      'faq.q2.a':
        'برای نصب اول حتماً فایل کامل Lucid-Setup را دانلود کنید. فایل کم‌حجم Lucid-Update (حدود ۲۵ مگابایت) فقط تغییرات نسخه جدید نسبت به نسخه‌های قبلی نصب‌شده روی سیستم شما را دارد.',
      'faq.q3.q': 'چطور می‌توانم عضو سرور شوم؟ آیا نیاز به ایمیل یا شماره تلفن هست؟',
      'faq.q3.a':
        'خیر. لوسید مخصوص گروه‌های خصوصی دوستان است؛ فقط با یک نام کاربری، رمز عبور و کد دعوت از یکی از اعضای سرور می‌توانید ثبت‌نام کنید.',
      'faq.q4.q': 'روی لینوکس نسخه .deb بهتر است یا AppImage؟',
      'faq.q4.a':
        'روی اوبونتو و دبیان، بسته .deb راحت‌تر و سازگارتر است (بدون نیاز به FUSE 2). روی سایر توزیع‌ها می‌توانید از AppImage استفاده کنید. هر دو از نسخه ۱.۰.۲۲ به بعد از آپدیت امضاشده درون‌برنامه‌ای پشتیبانی می‌کنند.',
      'faq.q5.q': 'آیا هنگام اختلال اینترنت یا با VPN هم کار می‌کند؟',
      'faq.q5.a':
        'بله. لوسید به‌صورت خودکار مسیر مستقیم و گیت‌وی‌های رله تاییدشده را تست می‌کند و کم‌تاخیرترین مسیر پایدار را انتخاب می‌کند؛ بدون جمع‌آوری موقعیت مکانی و بدون قطع تماس هنگام تغییر مسیرهای جدید.',
      'footer.tagline': 'ویس، استریم و چت خصوصی برای دوستان',
      badgeText: (v) => `نسخه ${v} منتشر شد · ویندوز و لینوکس x64`,
    },
    en: {
      pageTitle: 'Lucid — Crystal-clear voice, streams and chat for friends',
      pageDesc:
        'Lucid is a fast, private desktop app for Windows and Linux x64 featuring local neural noise cancellation, 4K/60 FPS screen sharing, smart relay routing, and 1 GB file transfers.',
      'nav.features': 'Features',
      'nav.download': 'Download',
      'nav.versions': 'Releases',
      'nav.faq': 'FAQ',
      'nav.github': 'GitHub',
      'nav.cta': 'Download Lucid',
      'hero.title': 'Crystal-clear voice, sharp streams, built for friends',
      'hero.subtitle':
        'Lucid is a lightweight private desktop app for voice, video, up to 4K/60 FPS screen sharing, and chat — with local neural noise suppression, smart relay routing, and zero paywalls.',
      'hero.primaryWin': 'Download for Windows (x64)',
      'hero.primaryLinux': 'Download for Linux (.deb)',
      'hero.secondaryCta': 'All downloads & Linux',
      'hero.secondaryWin': 'All downloads & Windows',
      'hero.metaTrust': 'Ed25519-signed differential in-app updates',
      'demo.label': 'Mic noise filter:',
      'demo.rnnoise': 'Balanced low-CPU 48 kHz speech noise suppression on your PC',
      'demo.gtcrn': 'Neural voice isolation tuned for noisy rooms and keyboards',
      'demo.dfn3': 'Full-band 48 kHz DeepFilterNet 3 + Chrome-wide echo cancellation',
      'stats.audio': 'Local neural audio + echo cancellation',
      'stats.stream': 'Screen sharing up to 64 Mbps',
      'stats.files': 'Streamed file transfers without compression',
      'stats.free': 'Every frame, theme and bitrate unlocked',
      'download.kicker': 'Direct Downloads',
      'download.title': 'Download Lucid for desktop',
      'download.subtitle':
        'Official installers are fetched live from GitHub Releases. Future updates install cleanly inside Lucid with compact signed downloads.',
      'download.recommended': 'Recommended for your OS',
      'download.win.title': 'Windows 10 & 11 (x64)',
      'download.win.desc':
        'One-click per-user installer with no admin prompt required. Includes own-audio-excluded system audio screen sharing, local game presence, and live Clearwave taskbar indicator.',
      'download.win.full': 'Download Full Installer (.exe)',
      'download.win.compact': 'Compact Updater (existing users)',
      'download.win.note1': 'Keeps existing Driftcall / Lucid accounts, settings, and local cache.',
      'download.win.note2': 'Subsequent releases verify Ed25519 signatures and update from the title bar.',
      'download.linux.title': 'Linux (x64)',
      'download.linux.desc':
        'Native desktop integration with XDG autostart, system keyring support, PipeWire/Wayland screen sharing, and signed in-app updates.',
      'download.linux.deb': 'Debian / Ubuntu Package (.deb)',
      'download.linux.appimage': 'Universal AppImage',
      'download.copy': 'Copy',
      'download.copied': 'Copied!',
      'download.linux.note': 'Publisher Ed25519 signature and SHA-256 digest are verified before install.',
      'features.kicker': 'Core Features',
      'features.title': 'Engineered for clarity, low latency, and zero bloat',
      'features.subtitle': 'No ads, no telemetry, and no artificial quality tiers locked behind monthly subscriptions.',
      'features.f1.title': 'Local neural noise cancellation & real echo suppression',
      'features.f1.desc':
        'Choose between RNNoise, GTCRN, full-band 48 kHz DeepFilterNet 3, or System suppression. Clarity and Studio listening EQ apply strictly to remote voices while keeping your microphone clean and echo-free.',
      'features.f2.title': 'Screen sharing up to 4K & 60 FPS',
      'features.f2.desc':
        'Built-in Sharp HD (1080p/60fps/16Mbps), Smooth, Data Saver, and High Detail presets up to 2160p and 64 Mbps, complete with live resolution, FPS, and bitrate telemetry.',
      'features.f3.title': 'Smart relay routing & resilience',
      'features.f3.desc':
        'Automatically probes the direct path and verified gateways before sign-in, keeping traffic encrypted to the core while letting participants on different routes share one LiveKit room.',
      'features.f4.title': 'Profiles, frames & cosmetics included',
      'features.f4.desc':
        '30 animated banners, 50 avatar frames, 34 effects, 24 app themes, 320 stickers, 40 built-in GIFs, isolated Tenor search, Soundboard, and on-device camera background blur.',
      'features.f5.title': 'Fast chat & 1 GB file transfers',
      'features.f5.desc':
        'Private servers, DMs, replies, pins, search, animated super reactions, 8 MiB inline media previews, and streamed attachments up to 1 GB.',
      'features.f6.title': 'Pinned TLS & signed updates',
      'features.f6.desc':
        'Pinned certificate verification straight to the core host, Ed25519-verified differential updates, and strictly local game matching that never uploads process paths.',
      'start.kicker': 'Quick Start',
      'start.title': 'In voice in under a minute',
      'start.s1.title': 'Download & install',
      'start.s1.desc':
        'Grab the Windows installer or Linux package above. On Windows, Lucid installs per-user with a single click.',
      'start.s2.title': 'Sign up with an invite',
      'start.s2.desc':
        'Click Create account and paste the invite code from your friend to join your private server immediately.',
      'start.s3.title': 'Join voice & share',
      'start.s3.desc':
        'Hop into Lounge, preview your mic with live before/after noise filtering, and stream in Sharp HD.',
      'versions.kicker': 'Official Archive',
      'versions.title': 'Releases & downloads',
      'versions.allLink': 'View all on GitHub ↗',
      'versions.loading': 'Fetching latest releases from GitHub...',
      'versions.live': 'Live from GitHub Releases',
      'versions.cached': 'Showing verified release snapshot (visit GitHub for full history)',
      'versions.latestBadge': 'Latest',
      'faq.kicker': 'Common Questions',
      'faq.title': 'Frequently asked questions',
      'faq.q1.q': 'Why does Windows SmartScreen warn on the first install?',
      'faq.q1.a':
        'Lucid Windows builds do not carry a commercial Authenticode certificate. Click "More info" and then "Run anyway". In-app updates independently verify the Ed25519 publisher signature and SHA-256 checksum.',
      'faq.q2.q': 'What is the difference between Lucid-Setup and Lucid-Update on Windows?',
      'faq.q2.a':
        'Use Lucid-Setup for fresh installations. Lucid-Update (~25 MB) is a compact differential updater for existing Lucid users that reconstructs the new build from your cached previous installer.',
      'faq.q3.q': 'Do I need an email address or phone number to join?',
      'faq.q3.a':
        'No. Lucid is built for small private groups of friends — you only need a username, password, and an invite code from a member.',
      'faq.q4.q': 'Should I pick .deb or AppImage on Linux?',
      'faq.q4.a':
        'On Debian and Ubuntu, the .deb package is recommended (no FUSE 2 needed). On other distros, use the AppImage. From 1.0.22 onward, both support signed in-app updates.',
      'faq.q5.q': 'Does Lucid work with VPNs or unstable routes?',
      'faq.q5.a':
        'Yes. Lucid probes both the direct path and authenticated gateways before sign-in, picking the lowest-latency stable route without collecting location or dropping live sockets.',
      'footer.tagline': 'Voice, streams and messages for friends',
      badgeText: (v) => `Version ${v} released · Windows & Linux x64`,
    },
  }

  const MODE_TITLES = {
    rnnoise: 'RNNoise · Balanced',
    gtcrn: 'GTCRN · Neural isolation',
    dfn3: 'DeepFilterNet 3 · Full band',
  }

  let lang = detectInitialLang()
  let currentMode = 'dfn3'
  let releases = FALLBACK_RELEASES
  let releaseStatusKey = 'versions.loading'
  const isLinux = /linux/i.test(navigator.userAgent || '') && !/android/i.test(navigator.userAgent || '')

  function detectInitialLang() {
    const param = new URLSearchParams(location.search).get('lang')
    if (param === 'en' || param === 'fa') return param
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved === 'en' || saved === 'fa') return saved
    } catch {}
    return 'fa'
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return ''
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    return Math.max(1, Math.round(bytes / 1024)) + ' KB'
  }

  function safeGitHubUrl(url) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') return parsed.href
    } catch {}
    return `https://github.com/${REPO}/releases`
  }

  function findLatestForPlatform(list) {
    let winRelease = null
    let winSetup = null
    let winUpdate = null
    let linuxRelease = null
    let linuxDeb = null
    let linuxAppImage = null
    let linuxSums = null

    for (const rel of list) {
      const assets = Array.isArray(rel.assets) ? rel.assets : []
      if (!winSetup) {
        const setup = assets.find((a) => /^Lucid-Setup-.*\.exe$/i.test(a.name))
        if (setup) {
          winRelease = rel
          winSetup = setup
          winUpdate = assets.find((a) => /^Lucid-Update-.*\.exe$/i.test(a.name)) || null
        }
      }
      if (!linuxDeb && !linuxAppImage) {
        const deb = assets.find((a) => /\.deb$/i.test(a.name))
        const appImage = assets.find((a) => /\.AppImage$/i.test(a.name))
        if (deb || appImage) {
          linuxRelease = rel
          linuxDeb = deb || null
          linuxAppImage = appImage || null
          linuxSums = assets.find((a) => /SHA256SUMS\.txt$/i.test(a.name)) || null
        }
      }
    }
    return { winRelease, winSetup, winUpdate, linuxRelease, linuxDeb, linuxAppImage, linuxSums }
  }

  function applyReleases() {
    const { winRelease, winSetup, winUpdate, linuxRelease, linuxDeb, linuxAppImage, linuxSums } =
      findLatestForPlatform(releases)
    const dict = I18N[lang]
    const topTag = releases[0]?.tag_name || 'v1.0.23'
    const topVersion = topTag.replace(/^v/, '')

    const navVer = document.getElementById('nav-version')
    if (navVer) navVer.textContent = topTag

    const badgeEl = document.querySelector('[data-i18n="hero.badge"]')
    if (badgeEl) badgeEl.textContent = dict.badgeText(topVersion)

    // Windows download card
    if (winRelease && winSetup) {
      const winVer = document.getElementById('win-version-line')
      if (winVer) winVer.textContent = `${winRelease.tag_name} · Windows x64`
      const fullLink = document.getElementById('dl-win-full')
      const fullSize = document.getElementById('dl-win-full-size')
      if (fullLink) fullLink.href = safeGitHubUrl(winSetup.browser_download_url)
      if (fullSize) fullSize.textContent = formatBytes(winSetup.size)
      const upLink = document.getElementById('dl-win-update')
      const upSize = document.getElementById('dl-win-update-size')
      if (winUpdate && upLink) {
        upLink.classList.remove('hidden')
        upLink.href = safeGitHubUrl(winUpdate.browser_download_url)
        if (upSize) upSize.textContent = formatBytes(winUpdate.size)
      } else if (upLink) {
        upLink.classList.add('hidden')
      }
    }

    // Linux download card
    if (linuxRelease) {
      const linuxVer = document.getElementById('linux-version-line')
      if (linuxVer) linuxVer.textContent = `${linuxRelease.tag_name} · Debian / Ubuntu & AppImage`
      const debLink = document.getElementById('dl-linux-deb')
      const debSize = document.getElementById('dl-linux-deb-size')
      const appLink = document.getElementById('dl-linux-appimage')
      const appSize = document.getElementById('dl-linux-appimage-size')
      const cmdEl = document.getElementById('linux-cmd')
      const sumsEl = document.getElementById('dl-linux-sums')
      if (linuxDeb && debLink) {
        debLink.href = safeGitHubUrl(linuxDeb.browser_download_url)
        if (debSize) debSize.textContent = formatBytes(linuxDeb.size)
        if (cmdEl) cmdEl.textContent = `sudo apt install ./${linuxDeb.name}`
      }
      if (linuxAppImage && appLink) {
        appLink.href = safeGitHubUrl(linuxAppImage.browser_download_url)
        if (appSize) appSize.textContent = formatBytes(linuxAppImage.size)
      }
      if (linuxSums && sumsEl) {
        sumsEl.href = safeGitHubUrl(linuxSums.browser_download_url)
      }
    }

    // Hero primary CTA & OS highlighting
    const heroBtn = document.getElementById('hero-download')
    const heroLabel = document.getElementById('hero-download-label')
    const heroSec = document.querySelector('[data-i18n="hero.secondaryCta"]')
    const heroMeta = document.getElementById('hero-file-meta')
    const winCard = document.getElementById('card-windows')
    const linuxCard = document.getElementById('card-linux')
    const winBadge = document.getElementById('badge-win')
    const linuxBadge = document.getElementById('badge-linux')

    if (isLinux && linuxDeb) {
      if (heroBtn) heroBtn.href = safeGitHubUrl(linuxDeb.browser_download_url)
      if (heroLabel) heroLabel.textContent = dict['hero.primaryLinux']
      if (heroSec) heroSec.textContent = dict['hero.secondaryWin']
      if (heroMeta) heroMeta.textContent = `${linuxDeb.name} · ${formatBytes(linuxDeb.size)}`
      linuxCard?.classList.add('featured')
      linuxBadge?.classList.remove('hidden')
      winCard?.classList.remove('featured')
      winBadge?.classList.add('hidden')
    } else if (winSetup) {
      if (heroBtn) heroBtn.href = safeGitHubUrl(winSetup.browser_download_url)
      if (heroLabel) heroLabel.textContent = dict['hero.primaryWin']
      if (heroSec) heroSec.textContent = dict['hero.secondaryCta']
      if (heroMeta) heroMeta.textContent = `${winSetup.name} · ${formatBytes(winSetup.size)}`
      winCard?.classList.add('featured')
      winBadge?.classList.remove('hidden')
      linuxCard?.classList.remove('featured')
      linuxBadge?.classList.add('hidden')
    }

    renderReleaseArchive()
  }

  function renderReleaseArchive() {
    const statusEl = document.getElementById('release-status')
    const listEl = document.getElementById('release-list')
    if (!listEl) return
    const dict = I18N[lang]
    if (statusEl) statusEl.textContent = dict[releaseStatusKey] || ''

    listEl.textContent = ''
    const dateFormatter = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })

    releases.slice(0, 6).forEach((rel, idx) => {
      const assets = (rel.assets || []).filter(
        (a) =>
          /\.(exe|deb|AppImage)$/i.test(a.name) ||
          /SHA256SUMS\.txt$/i.test(a.name),
      )
      if (!assets.length) return

      const row = document.createElement('article')
      row.className = 'release-row'

      const top = document.createElement('div')
      top.className = 'release-top'

      const tagWrap = document.createElement('div')
      tagWrap.className = 'release-tag-wrap'

      const tagLink = document.createElement('a')
      tagLink.className = 'release-tag'
      tagLink.href = safeGitHubUrl(rel.html_url || `https://github.com/${REPO}/releases/tag/${rel.tag_name}`)
      tagLink.target = '_blank'
      tagLink.rel = 'noopener noreferrer'
      tagLink.textContent = rel.tag_name
      tagWrap.appendChild(tagLink)

      if (idx === 0) {
        const latestBadge = document.createElement('span')
        latestBadge.className = 'release-latest'
        latestBadge.textContent = dict['versions.latestBadge']
        tagWrap.appendChild(latestBadge)
      }

      const dateEl = document.createElement('span')
      dateEl.className = 'release-date'
      if (rel.published_at) {
        const d = new Date(rel.published_at)
        if (!Number.isNaN(d.getTime())) dateEl.textContent = dateFormatter.format(d)
      }

      top.append(tagWrap, dateEl)

      const chips = document.createElement('div')
      chips.className = 'asset-chips'
      for (const asset of assets) {
        const chip = document.createElement('a')
        chip.className = 'asset-chip'
        chip.href = safeGitHubUrl(asset.browser_download_url)
        chip.append(document.createTextNode(asset.name))
        if (asset.size) {
          const size = document.createElement('small')
          size.textContent = formatBytes(asset.size)
          chip.appendChild(size)
        }
        chips.appendChild(chip)
      }

      row.append(top, chips)
      listEl.appendChild(row)
    })
  }

  function applyLanguage(nextLang) {
    lang = nextLang === 'en' ? 'en' : 'fa'
    const dict = I18N[lang]
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr'
    document.title = dict.pageTitle
    const desc = document.querySelector('meta[name="description"]')
    if (desc) desc.setAttribute('content', dict.pageDesc)

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n')
      if (key && typeof dict[key] === 'string') el.textContent = dict[key]
    })

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      const active = btn.getAttribute('data-lang') === lang
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
    })

    updateDemoMode(currentMode)
    applyReleases()

    try {
      localStorage.setItem(STORAGE_KEY, lang)
    } catch {}
  }

  function updateDemoMode(mode) {
    currentMode = MODE_TITLES[mode] ? mode : 'dfn3'
    const waves = document.getElementById('demo-waves')
    const title = document.getElementById('demo-mode-title')
    const desc = document.getElementById('demo-mode-desc')
    if (waves) waves.setAttribute('data-mode', currentMode)
    if (title) title.textContent = MODE_TITLES[currentMode]
    if (desc) desc.textContent = I18N[lang]['demo.' + currentMode]
    document.querySelectorAll('.mode-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.getAttribute('data-mode') === currentMode)
    })
  }

  // Event bindings
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyLanguage(btn.getAttribute('data-lang')))
  })

  document.querySelectorAll('.mode-pill').forEach((pill) => {
    pill.addEventListener('click', () => updateDemoMode(pill.getAttribute('data-mode')))
  })

  const copyBtn = document.getElementById('copy-linux-cmd')
  const linuxCmd = document.getElementById('linux-cmd')
  if (copyBtn && linuxCmd) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(linuxCmd.textContent || '')
        copyBtn.textContent = I18N[lang]['download.copied']
        setTimeout(() => {
          copyBtn.textContent = I18N[lang]['download.copy']
        }, 1600)
      } catch {}
    })
  }

  // Initial render with baked-in latest snapshot
  applyLanguage(lang)

  // Live refresh from GitHub Releases
  fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    })
    .then((data) => {
      const clean = Array.isArray(data)
        ? data.filter((r) => !r.draft && !r.prerelease && Array.isArray(r.assets) && r.assets.length)
        : []
      if (clean.length) {
        releases = clean
        releaseStatusKey = 'versions.live'
      } else {
        releaseStatusKey = 'versions.cached'
      }
      applyReleases()
    })
    .catch(() => {
      releaseStatusKey = 'versions.cached'
      renderReleaseArchive()
    })
})()
