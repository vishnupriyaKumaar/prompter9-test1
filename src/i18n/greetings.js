// The warm words the app greets people with, written in each language (not translated word by word).
// hello: the greeting, welcome: the line after the name, line: the promise, magic: the send-off,
// back: the sign-in welcome, choose: "Choose your language".
export const GREETINGS = {
  en: { hello: 'Hello', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
  ta: { hello: 'வணக்கம்', welcome: 'இன்னொரு அருமையான அமர்வுக்கு வரவேற்கிறோம்!', line: 'உங்கள் குரல், உங்கள் கதை, உங்கள் மேடை. ஒவ்வொரு நொடியையும் மறக்க முடியாததாக்குவோம்!', magic: 'வாங்க, ஒரு மேஜிக் செய்யலாம்!', back: 'மீண்டும் வருக', choose: 'உங்கள் மொழியைத் தேர்ந்தெடுங்கள்' },
  hi: { hello: 'नमस्ते', welcome: 'एक और शानदार सत्र में आपका स्वागत है!', line: 'आपकी आवाज़, आपकी कहानी, आपका मंच। आइए हर पल को यादगार बनाएं!', magic: 'चलिए, थोड़ा जादू करते हैं!', back: 'फिर से स्वागत है', choose: 'अपनी भाषा चुनें' },
  te: { hello: 'నమస్కారం', welcome: 'మరో ఉత్సాహభరితమైన సెషన్‌కు స్వాగతం!', line: 'మీ స్వరం, మీ కథ, మీ వేదిక. ప్రతి క్షణాన్ని మరపురానిదిగా చేద్దాం!', magic: 'రండి, కొంచెం మ్యాజిక్ చేద్దాం!', back: 'తిరిగి స్వాగతం', choose: 'మీ భాషను ఎంచుకోండి' },
  kn: { hello: 'ನಮಸ್ಕಾರ', welcome: 'ಮತ್ತೊಂದು ರೋಚಕ ಅವಧಿಗೆ ಸ್ವಾಗತ!', line: 'ನಿಮ್ಮ ಧ್ವನಿ, ನಿಮ್ಮ ಕಥೆ, ನಿಮ್ಮ ವೇದಿಕೆ. ಪ್ರತಿ ಕ್ಷಣವನ್ನೂ ಮರೆಯಲಾಗದಂತೆ ಮಾಡೋಣ!', magic: 'ಬನ್ನಿ, ಸ್ವಲ್ಪ ಮ್ಯಾಜಿಕ್ ಮಾಡೋಣ!', back: 'ಮತ್ತೆ ಸ್ವಾಗತ', choose: 'ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆರಿಸಿ' },
  ml: { hello: 'നമസ്കാരം', welcome: 'മറ്റൊരു ആവേശകരമായ സെഷനിലേക്ക് സ്വാഗതം!', line: 'നിങ്ങളുടെ ശബ്ദം, നിങ്ങളുടെ കഥ, നിങ്ങളുടെ വേദി. ഓരോ നിമിഷവും അവിസ്മരണീയമാക്കാം!', magic: 'വരൂ, കുറച്ച് മാജിക് ചെയ്യാം!', back: 'വീണ്ടും സ്വാഗതം', choose: 'നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക' },
  mr: { hello: 'नमस्कार', welcome: 'आणखी एका रोमांचक सत्रात आपले स्वागत!', line: 'तुमचा आवाज, तुमची गोष्ट, तुमचा मंच. प्रत्येक क्षण अविस्मरणीय बनवूया!', magic: 'चला, थोडी जादू करूया!', back: 'पुन्हा स्वागत', choose: 'तुमची भाषा निवडा' },
  bn: { hello: 'নমস্কার', welcome: 'আরেকটি দারুণ সেশনে স্বাগতম!', line: 'আপনার কণ্ঠ, আপনার গল্প, আপনার মঞ্চ। প্রতিটি মুহূর্তকে অবিস্মরণীয় করে তুলি!', magic: 'চলুন, একটু জাদু করি!', back: 'আবার স্বাগতম', choose: 'আপনার ভাষা বেছে নিন' },
  gu: { hello: 'નમસ્તે', welcome: 'વધુ એક રોમાંચક સત્રમાં આપનું સ્વાગત છે!', line: 'તમારો અવાજ, તમારી વાર્તા, તમારો મંચ. ચાલો દરેક ક્ષણને અવિસ્મરણીય બનાવીએ!', magic: 'ચાલો, થોડો જાદુ કરીએ!', back: 'ફરી સ્વાગત છે', choose: 'તમારી ભાષા પસંદ કરો' },
  pa: { hello: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', welcome: 'ਇੱਕ ਹੋਰ ਸ਼ਾਨਦਾਰ ਸੈਸ਼ਨ ਵਿੱਚ ਜੀ ਆਇਆਂ ਨੂੰ!', line: 'ਤੁਹਾਡੀ ਆਵਾਜ਼, ਤੁਹਾਡੀ ਕਹਾਣੀ, ਤੁਹਾਡਾ ਮੰਚ। ਆਓ ਹਰ ਪਲ ਨੂੰ ਯਾਦਗਾਰ ਬਣਾਈਏ!', magic: 'ਆਓ, ਥੋੜ੍ਹਾ ਜਾਦੂ ਕਰੀਏ!', back: 'ਫਿਰ ਜੀ ਆਇਆਂ ਨੂੰ', choose: 'ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ' },
  or: { hello: 'ନମସ୍କାର', welcome: 'ଆଉ ଏକ ଉତ୍ସାହଜନକ ସେସନକୁ ସ୍ୱାଗତ!', line: 'ଆପଣଙ୍କ ସ୍ୱର, ଆପଣଙ୍କ କାହାଣୀ, ଆପଣଙ୍କ ମଞ୍ଚ। ପ୍ରତିଟି ମୁହୂର୍ତ୍ତକୁ ଅବିସ୍ମରଣୀୟ କରିବା!', magic: 'ଆସନ୍ତୁ, ଟିକେ ଯାଦୁ କରିବା!', back: 'ପୁଣି ସ୍ୱାଗତ', choose: 'ଆପଣଙ୍କ ଭାଷା ବାଛନ୍ତୁ' },
  as: { hello: 'নমস্কাৰ', welcome: 'আন এটা উৎসাহজনক অধিৱেশনলৈ স্বাগতম!', line: 'আপোনাৰ কণ্ঠ, আপোনাৰ কাহিনী, আপোনাৰ মঞ্চ। আহক, প্ৰতিটো মুহূৰ্ত অবিস্মৰণীয় কৰি তোলোঁ!', magic: 'আহক, অলপ যাদু কৰোঁ!', back: 'পুনৰ স্বাগতম', choose: 'আপোনাৰ ভাষা বাছক' },
  ur: { hello: 'آداب', welcome: 'ایک اور شاندار سیشن میں خوش آمدید!', line: 'آپ کی آواز، آپ کی کہانی، آپ کا اسٹیج۔ آئیے ہر لمحے کو یادگار بنائیں!', magic: 'آئیے، تھوڑا جادو کریں!', back: 'دوبارہ خوش آمدید', choose: 'اپنی زبان منتخب کریں' },
  ne: { hello: 'नमस्ते', welcome: 'अर्को रोमाञ्चक सत्रमा स्वागत छ!', line: 'तपाईंको आवाज, तपाईंको कथा, तपाईंको मञ्च। हरेक पललाई अविस्मरणीय बनाऔं!', magic: 'आउनुहोस्, अलिकति जादु गरौं!', back: 'फेरि स्वागत छ', choose: 'आफ्नो भाषा छान्नुहोस्' },
  kok: { hello: 'नमस्कार', welcome: 'आनीक एका रोमांचक सत्राक येवकार!', line: 'तुमचो आवाज, तुमची कथा, तुमचो मंच. दर एक खिण अविस्मरणीय करूंया!', magic: 'येयात, थोडो जादू करूंया!', back: 'परतून येवकार', choose: 'तुमची भास वेंचात' },
  mai: { hello: 'प्रणाम', welcome: 'एकटा आओर रोमांचक सत्र मे अहाँक स्वागत अछि!', line: 'अहाँक आवाज, अहाँक कथा, अहाँक मंच। चलू हर पल केँ यादगार बनाबी!', magic: 'चलू, किछु जादू करी!', back: 'फेर स्वागत अछि', choose: 'अपन भाषा चुनू' },
  sa: { hello: 'नमस्ते', welcome: 'अपरस्मिन् रोचके सत्रे स्वागतम्!', line: 'भवतः स्वरः, भवतः कथा, भवतः रङ्गमञ्चः। प्रत्येकं क्षणं स्मरणीयं कुर्मः!', magic: 'आगच्छतु, किञ्चित् इन्द्रजालं कुर्मः!', back: 'पुनः स्वागतम्', choose: 'भाषां चिनोतु' },
  doi: { hello: 'नमस्ते', welcome: 'इक होर रोमांचक सत्र च तुंदा स्वागत ऐ!', line: 'तुंदी आवाज़, तुंदी कहानी, तुंदा मंच। आओ हर पल गी यादगार बनाचै!', magic: 'आओ, थोड़ा जादू करचै!', back: 'फ्ही स्वागत ऐ', choose: 'अपनी भाशा चुनो' },
  brx: { hello: 'खुलुमबाय', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
  ks: { hello: 'آداب', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
  sd: { hello: 'سلام', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
  mni: { hello: 'খুরুমজরি', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
  sat: { hello: 'ᱡᱚᱦᱟᱨ', welcome: 'Welcome to another exciting session!', line: 'Your voice, your story, your stage. Let’s make every second unforgettable!', magic: 'Let’s make some magic!', back: 'Welcome back', choose: 'Choose your language' },
};
export const greetingsFor = (lang) => GREETINGS[lang] || GREETINGS.en;
/** English names, shown under each language's own name on the language screen. */
export const ENGLISH_NAMES = {
  en: 'English', ta: 'Tamil', hi: 'Hindi', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi', or: 'Odia', as: 'Assamese',
  ur: 'Urdu', ne: 'Nepali', kok: 'Konkani', mai: 'Maithili', sa: 'Sanskrit', doi: 'Dogri', brx: 'Bodo', ks: 'Kashmiri', sd: 'Sindhi', mni: 'Manipuri', sat: 'Santali',
};
export const RTL = new Set(['ur', 'ks', 'sd']);
