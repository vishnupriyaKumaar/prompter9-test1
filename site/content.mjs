// The public pages of Prompter9: what search engines (SEO), AI answer engines (AEO) and
// generative AI assistants (GEO) read. The app itself sits behind sign-in, so these pages carry
// the facts about it. scripts/site-pages.mjs turns them into plain, fast HTML at build time,
// with structured data, a sitemap, robots.txt and llms.txt.
//
// Keep every statement true to the app: AI assistants quote these pages word for word.

export const BRAND = {
  name: 'Prompter9',
  maker: '7 MILES PER SECOND',
  makerShort: '7MPS',
  tagline: 'The AI teleprompter that follows your voice',
  summary:
    'Prompter9 is an AI teleprompter and video recording studio that works in the web browser on phones, tablets and computers. You write or upload a script, read it over a live camera preview, and AI Auto Sync scrolls the text at the pace you speak: it moves when you talk and waits when you pause. It works in English, Tamil and 21 other Indian languages, records in up to 4K where the camera allows, and lets you trim and download each take.',
};

/** Questions people ask, answered directly in the first sentence (for answer engines). */
export const FAQS = [
  ['What is Prompter9?', 'Prompter9 is an AI teleprompter app with a built-in video recorder. It shows your script over a live camera preview, scrolls it at the pace you speak with AI Auto Sync, and lets you record, trim and download your video. It runs in the browser on phones, tablets and computers, so there is nothing to install.'],
  ['How does AI Auto Sync follow my voice?', 'AI Auto Sync listens to your voice, turns it into words, and matches those words to your script, so the line you are reading stays in the reading band. The text moves while you speak and stops when you pause. If you skip a line or go back, it finds your new place. A line is not scrolled away until you have finished saying it.'],
  ['Does Prompter9 work in Tamil?', 'Yes. You can write and read scripts in Tamil, use the whole app in Tamil, and AI Auto Sync can follow Tamil speech. Voice commands also work in Tamil, for example “பதிவைத் தொடங்கு” to start recording.'],
  ['Which languages does Prompter9 support?', 'The app can be used in English and the 22 languages of the Eighth Schedule of the Indian Constitution, including Tamil, Hindi, Telugu, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi and Odia. Scripts can be written in any of these. Which languages AI Auto Sync can hear depends on the speech engine your site and device provide; English and Tamil are fully supported.'],
  ['Does Prompter9 work on iPhone and Android?', 'Yes. Open Prompter9 in Safari on iPhone or iPad, or in Chrome on Android, and allow the camera and microphone. You can add it to the home screen to open it like an app. It also works in Chrome, Edge, Safari and Firefox on Windows, Mac and Linux computers.'],
  ['Can I upload my own script?', 'Yes. You can type or paste a script, or upload a PDF, Word (.doc or .docx) or text file. Scripts are kept in your library, can be sorted into folders, and follow your account to every device you sign in on.'],
  ['What happens if I pause or make a mistake while recording?', 'When you pause, the text waits for you. When you repeat a line, it does not jump backwards; when you skip ahead, it catches up with you. After the take, Prompter9 shows the words that were skipped, said differently, unclear or hesitated over, so you know what to practise.'],
  ['Can I control the teleprompter with my voice?', 'Yes. Say “start recording”, “stop recording” or “slow down” to control Prompter9 without touching the screen. The same commands work in Tamil and Hindi.'],
  ['What video quality can I record?', 'Prompter9 records at 720p, 1080p or 4K, depending on what your camera supports. You can trim the start and end of each take and download it as a video file to share on YouTube, Instagram, WhatsApp or anywhere else.'],
  ['What is Frame9?', 'Frame9 is Prompter9’s coaching score. After each take it rates six parts of your delivery out of 9: voice, speed, flow, actions, expressions and communication. A daily graph shows how your score rises over time.'],
  ['Is my voice or video uploaded?', 'Your videos are kept on your own device unless you choose to save them to the cloud. AI Auto Sync can work out your words on the device itself, so your voice does not leave it. If the site uses a cloud speech service instead, your sound is sent to it only while AI Auto Sync is listening.'],
  ['Can I use Prompter9 with a teleprompter glass or mirror rig?', 'Yes. Turn on mirror mode in the teleprompter settings and the text is flipped, so it reads correctly in the glass of a hardware teleprompter or beam-splitter rig.'],
  ['Do I need an account?', 'Yes. Signing in keeps your scripts, settings and cloud videos safe and available on every device. You can continue with Google or use your email address and a password.'],
];

export const FEATURES = [
  ['AI Auto Sync', 'The script scrolls with your voice: it moves as you speak, waits when you pause, and finds your place again if you skip a line.'],
  ['English, Tamil and 21 more languages', 'Use the app and write scripts in English, Tamil, Hindi and the other scheduled Indian languages. Voice commands work in English, Tamil and Hindi.'],
  ['Record, trim and download', 'Record over the live camera in up to 4K, trim the start and end, and download the video to share anywhere.'],
  ['Scripts from anywhere', 'Type, paste or upload PDF, Word and text files. Sort them into folders in your library.'],
  ['Feedback after every take', 'See which words were skipped, said differently, unclear or hesitated over, and practise only those.'],
  ['Frame9 coaching score', 'Six parts of your delivery scored out of 9 after each take, with a daily graph of your progress.'],
  ['Private, on-device listening', 'AI Auto Sync can hear you on the device itself: free, private, and working offline once downloaded.'],
  ['Every screen size', 'Phones, tablets and computers, portrait or landscape, with the text at the top, middle or bottom of the screen and mirror mode for glass rigs.'],
];

export const STEPS = [
  ['Sign in', 'Open Prompter9 and continue with Google, or use your email address. Choose your language the first time.'],
  ['Add your script', 'Write or paste it in the editor, or upload a PDF, Word or text file.'],
  ['Choose how the text moves', 'Pick AI Auto Sync to follow your voice, Timed for a steady speed, or Manual to scroll yourself. Set the text size and where the reading line sits.'],
  ['Record', 'Press the record button, look into the lens and speak. With AI Auto Sync the words keep pace with you and wait when you pause.'],
  ['Review and practise', 'Watch the take, see the words to practise and your Frame9 score, then record again or keep it.'],
  ['Trim and download', 'Trim the start and end and download the video, or save it to the cloud to open it on another device.'],
];

const list = (items) => `<ul class="ticks">${items.map(([t, d]) => `<li><strong>${t}.</strong> ${d}</li>`).join('')}</ul>`;
const steps = (items) => `<ol class="steps">${items.map(([t, d]) => `<li><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol>`;
const faqs = (items) => items.map(([q, a]) => `<details class="faq"><summary><h3>${q}</h3></summary><p>${a}</p></details>`).join('');

export const PAGES = [
  {
    path: '/ai-teleprompter/',
    lang: 'en',
    alternate: '/tamil-teleprompter/',
    title: 'Prompter9: AI Teleprompter App That Follows Your Voice',
    description: 'AI teleprompter and video recorder for phone and computer. AI Auto Sync scrolls your script as you speak, in English, Tamil and 21 more languages.',
    h1: 'The AI teleprompter that follows your voice',
    lead: BRAND.summary,
    hero: true,
    body: () => `
<section aria-labelledby="what"><h2 id="what">What Prompter9 does</h2>${list(FEATURES)}</section>
<section aria-labelledby="how"><h2 id="how">How it works</h2>${steps(STEPS.slice(0, 4))}<p><a href="/how-to-use/">Read the full guide</a></p></section>
<section aria-labelledby="who"><h2 id="who">Who it is for</h2>
<p>Prompter9 is made for anyone who speaks to a camera: YouTube creators, teachers recording lessons, news readers and anchors, leaders recording messages, sales and training teams, students making presentations, and speakers rehearsing a talk. Because it follows your voice, you can look into the lens and speak naturally instead of chasing the text or asking someone to scroll it.</p></section>
<section aria-labelledby="faq"><h2 id="faq">Common questions</h2>${faqs(FAQS.slice(0, 6))}<p><a href="/faq/">All questions and answers</a></p></section>`,
    schema: 'app',
  },
  {
    path: '/tamil-teleprompter/',
    lang: 'ta',
    alternate: '/ai-teleprompter/',
    title: 'Prompter9: தமிழ் AI டெலிப்ராம்ப்டர் செயலி, உங்கள் குரலைப் பின்தொடரும்',
    description: 'Prompter9 தமிழ் AI டெலிப்ராம்ப்டர்: நீங்கள் பேசும் வேகத்தில் ஸ்கிரிப்ட் நகரும், நிறுத்தினால் காத்திருக்கும். மொபைலிலும் கணினியிலும் வீடியோ பதிவு செய்யுங்கள்.',
    h1: 'உங்கள் குரலைப் பின்தொடரும் தமிழ் AI டெலிப்ராம்ப்டர்',
    lead: 'Prompter9 ஒரு AI டெலிப்ராம்ப்டர் மற்றும் வீடியோ பதிவுச் செயலி. மொபைல், டேப்லெட், கணினி என எதிலும் உலாவியிலேயே வேலை செய்யும். உங்கள் ஸ்கிரிப்டை எழுதுங்கள் அல்லது பதிவேற்றுங்கள், கேமராவைப் பார்த்துப் பேசுங்கள். AI Auto Sync நீங்கள் பேசும் வேகத்தில் வரிகளை நகர்த்தும்; நீங்கள் நிறுத்தினால் அதுவும் காத்திருக்கும்.',
    hero: true,
    body: () => `
<section aria-labelledby="what"><h2 id="what">Prompter9 என்ன செய்யும்</h2>
<ul class="ticks">
<li><strong>AI Auto Sync.</strong> நீங்கள் பேசும்போது ஸ்கிரிப்ட் நகரும், நிறுத்தும்போது நிற்கும். ஒரு வரியைத் தவறவிட்டாலும் நீங்கள் இருக்கும் இடத்தைத் தானே கண்டுபிடிக்கும்.</li>
<li><strong>முழுவதும் தமிழில்.</strong> செயலியைத் தமிழிலேயே பயன்படுத்தலாம், தமிழ் ஸ்கிரிப்ட் எழுதலாம், தமிழில் பேசினாலும் பின்தொடரும்.</li>
<li><strong>குரல் கட்டளைகள்.</strong> “பதிவைத் தொடங்கு”, “ரெக்கார்டிங்கை நிறுத்துங்க”, “மெதுவாக” என்று சொன்னாலே போதும்.</li>
<li><strong>பதிவு, வெட்டு, பதிவிறக்கம்.</strong> 4K வரை வீடியோ பதிவு செய்து, தொடக்கமும் முடிவும் வெட்டி, பதிவிறக்கிப் பகிரலாம்.</li>
<li><strong>ஒவ்வொரு பதிவுக்குப் பிறகும் கருத்து.</strong> தவறவிட்ட, மாற்றிச் சொன்ன, தெளிவில்லாத சொற்களைக் காட்டும்; அவற்றை மட்டும் பயிற்சி செய்யலாம்.</li>
<li><strong>Frame9 மதிப்பெண்.</strong> குரல், வேகம், ஓட்டம், செயல்கள், முகபாவனை, தொடர்பு என ஆறு பகுதிகளுக்கும் 9க்கு மதிப்பெண், தினசரி வளர்ச்சி வரைபடத்துடன்.</li>
<li><strong>PDF, Word, உரைக் கோப்புகள்.</strong> உங்கள் ஸ்கிரிப்டை அப்படியே பதிவேற்றலாம்.</li>
</ul></section>
<section aria-labelledby="how"><h2 id="how">எப்படிப் பயன்படுத்துவது</h2>
<ol class="steps">
<li><h3>உள்நுழையுங்கள்</h3><p>Google மூலம் தொடருங்கள், அல்லது உங்கள் மின்னஞ்சலைப் பயன்படுத்துங்கள். முதல் முறை தமிழைத் தேர்ந்தெடுங்கள்.</p></li>
<li><h3>ஸ்கிரிப்டைச் சேருங்கள்</h3><p>எழுதுங்கள், ஒட்டுங்கள், அல்லது PDF / Word கோப்பைப் பதிவேற்றுங்கள்.</p></li>
<li><h3>AI Auto Sync-ஐத் தேர்ந்தெடுங்கள்</h3><p>உங்கள் குரலைப் பின்தொடர AI Auto Sync, ஒரே வேகத்துக்கு Timed, நீங்களே நகர்த்த Manual.</p></li>
<li><h3>பதிவு செய்யுங்கள்</h3><p>பதிவுப் பொத்தானை அழுத்தி, கேமராவைப் பார்த்து இயல்பாகப் பேசுங்கள்.</p></li>
</ol></section>
<section aria-labelledby="who"><h2 id="who">யாருக்கு</h2><p>YouTube படைப்பாளர்கள், பாடம் பதிவு செய்யும் ஆசிரியர்கள், செய்தி வாசிப்பாளர்கள், மக்களிடம் செய்தி சொல்லும் தலைவர்கள், விற்பனை மற்றும் பயிற்சிக் குழுக்கள், மாணவர்கள்: கேமராவைப் பார்த்துப் பேசும் அனைவருக்கும்.</p></section>
<p><a href="/ai-teleprompter/" hreflang="en">Read this page in English</a></p>`,
    schema: 'app',
  },
  {
    path: '/how-to-use/',
    lang: 'en',
    title: 'How to Use Prompter9: Record a Video With an AI Teleprompter',
    description: 'Step by step: add your script, choose AI Auto Sync, record while the text follows your voice, then trim and download your video with Prompter9.',
    h1: 'How to record a video with Prompter9',
    lead: 'Six steps from a script to a finished video. Each takes a minute or less, on a phone or a computer.',
    body: () => `
<section aria-labelledby="steps"><h2 id="steps">The steps</h2>${steps(STEPS)}</section>
<section aria-labelledby="tips"><h2 id="tips">Tips for a natural take</h2>
<ul class="ticks">
<li><strong>Put the reading line near the lens.</strong> On a phone, choose Top so your eyes stay close to the camera.</li>
<li><strong>Speak at your normal pace.</strong> AI Auto Sync keeps up with you; there is no need to slow down for it.</li>
<li><strong>Pause whenever you like.</strong> The text waits, so you can breathe, smile or think.</li>
<li><strong>Find a quiet place.</strong> Less background noise means AI Auto Sync hears you better and your sound is cleaner.</li>
<li><strong>Practise the hard words.</strong> After each take, Prompter9 lists the words to practise.</li>
</ul></section>`,
    schema: 'howto',
  },
  {
    path: '/faq/',
    lang: 'en',
    title: 'Prompter9 FAQ: AI Teleprompter Questions and Answers',
    description: 'How AI Auto Sync follows your voice, Tamil and other languages, iPhone and Android, uploading scripts, privacy, video quality and Frame9, answered.',
    h1: 'Questions and answers',
    lead: 'Everything people usually ask about Prompter9, answered in plain words.',
    body: () => `<section aria-label="Questions and answers">${FAQS.map(([q, a]) => `<article class="qa"><h2>${q}</h2><p>${a}</p></article>`).join('')}</section>`,
    schema: 'faq',
  },
  {
    path: '/privacy/',
    lang: 'en',
    title: 'Privacy Policy | Prompter9',
    description: 'How Prompter9 handles your account, scripts, videos and voice: what is kept, where, and the choices you have.',
    h1: 'Privacy Policy',
    lead: 'This policy explains what Prompter9 keeps about you, where it is kept, and the choices you have. Updated __UPDATED__.',
    body: ({ contact }) => `
<section><h2>What we keep</h2><ul class="ticks">
<li><strong>Your account.</strong> Your name, email address and phone number. If you continue with Google, Google shares your name and email address with us. Passwords and phone numbers are stored only as salted scrypt hashes, never as plain text. The phone number is used only to confirm it is you if you forget your password.</li>
<li><strong>Your scripts and settings.</strong> Kept on your device and, when you are signed in, on this site’s private storage, so they follow you to your other devices.</li>
<li><strong>Your videos.</strong> Kept on your own device. A video is uploaded only when you choose to save it to the cloud.</li>
</ul></section>
<section><h2>Your voice and AI Auto Sync</h2><p>AI Auto Sync needs to hear you to follow your voice. Depending on your settings and the site, your words are worked out in one of three ways: on your device itself, where your voice does not leave it; by your browser’s own speech recognition, which may use your browser maker’s service; or by the Deepgram speech service, which receives your sound only while AI Auto Sync is listening. If the site has the exact check after each take switched on, the sound of that take is sent to this site’s own speech service, read once and deleted. You can turn the exact check off in Settings.</p></section>
<section><h2>What we do not do</h2><p>We do not sell your data or show advertising, and Prompter9 does not use your scripts, voice or videos to train AI models. Speech services used for AI Auto Sync handle your sound under their own privacy terms.</p></section>
<section><h2>Your choices</h2><p>You can delete scripts and videos at any time in the app. You can remove the on-device speech model in Settings. To delete your account and everything stored with it, ${contact ? `write to <a href="mailto:${contact}">${contact}</a>` : 'contact 7 MILES PER SECOND'} from the email address of your account.</p></section>
<section><h2>Cookies and storage</h2><p>Prompter9 uses your browser’s storage to keep you signed in and to keep your scripts, settings and videos on your device. A short-lived cookie protects the Continue with Google step. There are no advertising or tracking cookies.</p></section>
<section><h2>Children</h2><p>Prompter9 is not meant for children under 13 without a parent or guardian.</p></section>
<section><h2>Changes and contact</h2><p>If this policy changes, the date at the top changes too. Prompter9 is made by 7 MILES PER SECOND.${contact ? ` Questions: <a href="mailto:${contact}">${contact}</a>.` : ''}</p></section>`,
    schema: 'page',
  },
  {
    path: '/terms/',
    lang: 'en',
    title: 'Terms of Use | Prompter9',
    description: 'The terms for using Prompter9, the AI teleprompter and video recording app by 7 MILES PER SECOND.',
    h1: 'Terms of Use',
    lead: 'By using Prompter9 you agree to these terms. Updated __UPDATED__.',
    body: ({ contact }) => `
<section><h2>Using Prompter9</h2><p>Prompter9 is a teleprompter and video recording app made by 7 MILES PER SECOND. You may use it to write and read scripts and to record, keep and share your own videos.</p></section>
<section><h2>Your account</h2><p>Keep your password private and tell us if you think someone else has used your account. You are responsible for what is done with your account.</p></section>
<section><h2>Your content</h2><p>Your scripts and videos stay yours. You give us only the permission needed to store them and show them to you on your devices. Do not use Prompter9 for content that is unlawful, that harms others, or that uses other people’s work or likeness without permission.</p></section>
<section><h2>AI features</h2><p>AI Auto Sync, the word-by-word feedback and Frame9 are aids, worked out automatically. They can make mistakes; check anything important yourself.</p></section>
<section><h2>Availability</h2><p>We work to keep Prompter9 running and your data safe, but the service is provided as it is, without a guarantee that it will always be available or free of errors. Keep your own copies of important videos.</p></section>
<section><h2>Changes and contact</h2><p>We may update these terms; the date at the top shows the latest version.${contact ? ` Questions: <a href="mailto:${contact}">${contact}</a>.` : ''}</p></section>`,
    schema: 'page',
  },
];
