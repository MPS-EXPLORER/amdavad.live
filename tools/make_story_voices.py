"""Record the Crime Branch story's dialogue with ElevenLabs.

    set ELEVEN_KEY=<your ElevenLabs API key>      (never put the key in this file or in index.html)
    python tools/make_story_voices.py

Reads every story line out of index.html, speaks it with the voice cast below and writes
assets/voice/cb/<hash>.mp3 plus manifest.json (hash -> seconds). The game looks a line up by the
same hash of "speaker|text"; a line with no recording falls back to the browser's own voice.
Lines already recorded are skipped, so it is safe to run again after changing a few lines.
The screen shows the lines in Latin letters; DEV holds the same lines in Devanagari, which is what
is sent to the voice (it pronounces Hindi far better from Devanagari).
"""
import io, json, os, re, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'voice', 'cb')
MODEL = os.environ.get('ELEVEN_MODEL', 'eleven_turbo_v2_5')   # half the credits of multilingual v2, and takes language_code
FORMAT = 'mp3_44100_64'

# who speaks with which voice: (voice_id, stability, speed). 'hm' / 'hf' are the hero, male and female.
CAST = {
    'Inspector Rathod': ('nPczCjzI2devNBz1zQrb', .55, .95),   # Brian: deep, steady, in charge
    'Constable Popat':  ('iP95p4xoKVk53GoZ742B', .35, 1.05),  # Chris: light, easy-going, the comic
    'hm':               ('TX3LPaxmHKxFdv7VOQHJ', .40, 1.03),  # Liam: young and eager (Raju, Chintu)
    'hf':               ('FGY2WhTYpPnrIDTdsKH5', .40, 1.03),  # Laura: young and bright (Rajvi, Mithi)
    'Chhotu':           ('IKne3meq5aSn9XLyUdCD', .35, 1.05),  # Charlie: a cheerful young chaiwala
    'Bullet Bablu':     ('N2lVS1w4EtoT3dr4eOWO', .35, 1.0),   # Callum: gravel and swagger
    'Rasikbhai':        ('JBFqnCBsd6RMkjVDRZzb', .50, .97),   # George: a warm older shopkeeper
    'Firki Bhai':       ('SOYHLrjzK2X1ezoPC6cr', .30, 1.05),  # Harry: rough and jumpy
    'Pujari ji':        ('onwK4e9ZLuTAKqWW03F9', .60, .92),   # Daniel: calm and measured
    'Seth Dhanraj':     ('CwhRBWXzGAHq8TQ4Fs17', .45, .98),   # Roger: smooth, pleased with himself
}
HEROES = [('Raju', 'राजू', False), ('Rajvi', 'राजवी', True), ('Mithi', 'मीठी', True), ('Chintu', 'चिंटू', False)]
# the same swaps the game makes for a heroine (see stLines in index.html), in both scripts
FEM = [('Raju bhai', 'Raju ben', 'राजू भाई', 'राजू बेन'), ('ek ladka hai', 'ek ladki hai', 'एक लड़का है', 'एक लड़की है'),
       ('sabko jaanta hai', 'sabko jaanti hai', 'सबको जानता है', 'सबको जानती है'), ('Beta,', 'Beti,', 'बेटा,', 'बेटी,')]

DEV = {
 "Sir! Garam fafda-jalebi. Aur saath mein... teen garam case.": "सर! गरम फाफड़ा-जलेबी। और साथ में... तीन गरम केस।",
 "Popat. Pehle case. Phir jalebi.": "पोपट। पहले केस। फिर जलेबी।",
 "Case number ek: riverfront se ek hafte mein chaudah bike gayab. Log bolte hain, Bullet Gang.": "केस नंबर एक: रिवरफ्रंट से एक हफ़्ते में चौदह बाइक गायब। लोग बोलते हैं, बुलेट गैंग।",
 "Case number do?": "केस नंबर दो?",
 "Uttarayan aa rahi hai, sir. Bazaar mein kaanch wala Chinese manjha bik raha hai. Banned hai, phir bhi!": "उत्तरायण आ रही है, सर। बाज़ार में काँच वाला चाइनीज़ मांजा बिक रहा है। बैन है, फिर भी!",
 "Aur teesra?": "और तीसरा?",
 "Purane shehar ke mandir se chaar sau saal purani murti chori. Seedha upar se phone aaya hai.": "पुराने शहर के मंदिर से चार सौ साल पुरानी मूर्ति चोरी। सीधा ऊपर से फ़ोन आया है।",
 "Teen case. Ek hafta. Hamein aisa aadmi chahiye jo Amdavad ki har gali, har pol jaanta ho.": "तीन केस। एक हफ़्ता। हमें ऐसा आदमी चाहिए जो अमदावाद की हर गली, हर पोल जानता हो।",
 "Sir... ek ladka hai. Raju. Kitli se lekar Manek Chowk tak, sabko jaanta hai.": "सर... एक लड़का है। राजू। कीटली से लेकर माणेक चौक तक, सबको जानता है।",
 "Bulao usse.": "बुलाओ उसे।",
 "Aapne bulaya, sahab? Maine kuch nahi kiya, kasam se!": "आपने बुलाया, साहब? मैंने कुछ नहीं किया, क़सम से!",
 "Daro mat. Aaj se tum Crime Branch ke khabri ho. Khabri number one.": "डरो मत। आज से तुम क्राइम ब्रांच के ख़बरी हो। ख़बरी नंबर वन।",
 "Pagaar nahi hai. Par har case pe police ki taraf se inaam milega. Aur jalebi.": "पगार नहीं है। पर हर केस पे पुलिस की तरफ़ से इनाम मिलेगा। और जलेबी।",
 "Pehla case: Bullet Gang. Atal Bridge ke paas Chhotu ki kitli hai. Woh sab dekhta hai.": "पहला केस: बुलेट गैंग। अटल ब्रिज के पास छोटू की कीटली है। वो सब देखता है।",
 "Jao, poochho. Aur Raju... kisi ko pata na chale ki tum hamare aadmi ho.": "जाओ, पूछो। और राजू... किसी को पता न चले कि तुम हमारे आदमी हो।",
 "Bullet Gang riverfront se bike utha rahi hai. Chhotu ki kitli Atal Bridge ke paas hai.": "बुलेट गैंग रिवरफ्रंट से बाइक उठा रही है। छोटू की कीटली अटल ब्रिज के पास है।",
 "Jao, poochho usne kya dekha.": "जाओ, पूछो उसने क्या देखा।",
 "Arre Raju bhai! Cutting ya special?": "अरे राजू भाई! कटिंग या स्पेशल?",
 "Aaj chai nahi, khabar chahiye. Riverfront se bike kaun utha raha hai?": "आज चाय नहीं, ख़बर चाहिए। रिवरफ्रंट से बाइक कौन उठा रहा है?",
 "Dheere bol! Roz raat ko ek tempo aata hai. Bike le jaate hain Jamalpur ke maidan mein, neeli tirpal ke neeche.": "धीरे बोल! रोज़ रात को एक टेम्पो आता है। बाइक ले जाते हैं जमालपुर के मैदान में, नीली तिरपाल के नीचे।",
 "Unka boss hai Bullet Bablu. Uski bike ki awaaz se kabootar bhi udd jaate hain.": "उनका बॉस है बुलेट बबलू। उसकी बाइक की आवाज़ से कबूतर भी उड़ जाते हैं।",
 "Thanks, Chhotu. Chai udhaar rahi.": "थैंक्स, छोटू। चाय उधार रही।",
 "Sahab, bike Jamalpur ke maidan mein hain. Neeli tirpal ke neeche. Boss ka naam Bullet Bablu.": "साहब, बाइक जमालपुर के मैदान में हैं। नीली तिरपाल के नीचे। बॉस का नाम बुलेट बबलू।",
 "Hamari naak ke neeche! Shabaash, khabri.": "हमारी नाक के नीचे! शाबाश, ख़बरी।",
 "Sir, maidan toh yahan se dikhta hai... maine socha tha shaadi ka mandap hai.": "सर, मैदान तो यहाँ से दिखता है... मैंने सोचा था शादी का मंडप है।",
 "Bina saboot ke main kisi ko pakad nahi sakta. Un bike ki number plate ki photo chahiye.": "बिना सबूत के मैं किसी को पकड़ नहीं सकता। उन बाइक की नंबर प्लेट की फ़ोटो चाहिए।",
 "Ye le camera. Flash band rakhna... arre, is mein toh flash band hi nahi hota.": "ये ले कैमरा। फ़्लैश बंद रखना... अरे, इस में तो फ़्लैश बंद ही नहीं होता।",
 "Jaldi karna. Gang ke log kabhi bhi laut sakte hain.": "जल्दी करना। गैंग के लोग कभी भी लौट सकते हैं।",
 "Teeno photo mil gayi. Teeno bike chori ki hain! Wahin ruk, hum aa rahe hain.": "तीनों फ़ोटो मिल गईं। तीनों बाइक चोरी की हैं! वहीं रुक, हम आ रहे हैं।",
 "Sahab... lagta hai koi aur bhi aa raha hai. Bahut awaaz wali bike pe.": "साहब... लगता है कोई और भी आ रहा है। बहुत आवाज़ वाली बाइक पे।",
 "Oye! Meri bike ki photo? Tu hai kaun, photographer?": "ओए! मेरी बाइक की फ़ोटो? तू है कौन, फ़ोटोग्राफ़र?",
 "Main... number plate collector hoon. Shauk hai!": "मैं... नंबर प्लेट कलेक्टर हूँ। शौक़ है!",
 "Collect kar ke dikha! Bablu ko aaj tak kisi ne nahi pakda.": "कलेक्ट कर के दिखा! बबलू को आज तक किसी ने नहीं पकड़ा।",
 "Raju! Meri bike wahin khadi hai, le ja! Bas scratch mat lagana, EMI baaki hai!": "राजू! मेरी बाइक वहीं खड़ी है, ले जा! बस स्क्रैच मत लगाना, ई एम आई बाक़ी है!",
 "Arre arre arre! Ruk ja bhai, surrender! Petrol bhi khatam hone wala tha.": "अरे अरे अरे! रुक जा भाई, सरेंडर! पेट्रोल भी ख़त्म होने वाला था।",
 "Crime Branch, Bablu. Game over.": "क्राइम ब्रांच, बबलू। गेम ओवर।",
 "Bullet Gang khatam. Chaudah bike maalikon ko wapas mil gayi.": "बुलेट गैंग ख़त्म। चौदह बाइक मालिकों को वापस मिल गईं।",
 "Aur meri bike?": "और मेरी बाइक?",
 "Bas... ek chhota sa scratch hai.": "बस... एक छोटा सा स्क्रैच है।",
 "EMI!!": "ई एम आई!!",
 "Raju, ye lo. Crime Branch ki taraf se inaam: pandrah hazaar rupaye.": "राजू, ये लो। क्राइम ब्रांच की तरफ़ से इनाम: पंद्रह हज़ार रुपये।",
 "Uttarayan paanch din door hai. Kal kaanch wale manjhe se ek bike wale ka gala kat-te kat-te bacha.": "उत्तरायण पाँच दिन दूर है। कल काँच वाले मांजे से एक बाइक वाले का गला कटते कटते बचा।",
 "Banned hai, sir. Phir bhi har chhat pe mil raha hai.": "बैन है, सर। फिर भी हर छत पे मिल रहा है।",
 "Raju, patang bazaar jao. Lal Darwaja, Sidi Saiyyed ki jali ke paas. Rasikbhai se milo.": "राजू, पतंग बाज़ार जाओ। लाल दरवाज़ा, सीदी सैयद की जाली के पास। रसिकभाई से मिलो।",
 "Aavo aavo! Patang? Firki? Sab original, Amdavadi maal!": "आवो आवो! पतंग? फिरकी? सब ओरिजिनल, अमदावादी माल!",
 "Kaka, kaanch wala manjha kaun bech raha hai?": "काका, काँच वाला मांजा कौन बेच रहा है?",
 "Shhh! Woh Firki Bhai ka maal hai. Uske ladke yahan sample phenk ke jaate hain.": "श्श्श! वो फिरकी भाई का माल है। उसके लड़के यहाँ सैंपल फेंक के जाते हैं।",
 "Aas-paas chaar firki padi hain. Utha le, saboot hai. Par haath sambhal ke!": "आस-पास चार फिरकी पड़ी हैं। उठा ले, सबूत है। पर हाथ संभाल के!",
 "Sahab, chaar firki. Bechne wala: Firki Bhai.": "साहब, चार फिरकी। बेचने वाला: फिरकी भाई।",
 "Ye wahi kaanch hai. Lab bhejo, Popat.": "ये वही काँच है। लैब भेजो, पोपट।",
 "Sir, ek main rakh loon? Chhat pe pech ladaane ke liye?": "सर, एक मैं रख लूँ? छत पे पेच लड़ाने के लिए?",
 "Popat.": "पोपट।",
 "Sorry, sir.": "सॉरी, सर।",
 "Khabar pakki hai. Firki Bhai ka tempo roz Lal Darwaja se maal le ke nikalta hai.": "ख़बर पक्की है। फिरकी भाई का टेम्पो रोज़ लाल दरवाज़ा से माल ले के निकलता है।",
 "Uska peecha karo. Na zyada paas, na zyada door. Dikh gaye toh khel khatam.": "उसका पीछा करो। ना ज़्यादा पास, ना ज़्यादा दूर। दिख गए तो खेल ख़त्म।",
 "Aur horn mat bajana! Pichhli baar maine bajaya tha... lamba kissa hai.": "और हॉर्न मत बजाना! पिछली बार मैंने बजाया था... लंबा क़िस्सा है।",
 "Sahab, tempo Jamalpur ke tin wale godown mein ghus gaya!": "साहब, टेम्पो जमालपुर के टिन वाले गोदाम में घुस गया!",
 "Wahi godown! Bablu ke maidan ke bagal mein. Hum nikal rahe hain.": "वही गोदाम! बबलू के मैदान के बग़ल में। हम निकल रहे हैं।",
 "Raju, raid se pehle saboot chahiye. Bahar rakhe crate ki photo lo. Jaldi!": "राजू, रेड से पहले सबूत चाहिए। बाहर रखे क्रेट की फ़ोटो लो। जल्दी!",
 "Kaun hai re? Mere godown mein selfie le raha hai?": "कौन है रे? मेरे गोदाम में सेल्फ़ी ले रहा है?",
 "Firki Bhai, smile please! Crime Branch ke liye.": "फिरकी भाई, स्माइल प्लीज़! क्राइम ब्रांच के लिए।",
 "Crime Branch?! Bhaago!!": "क्राइम ब्रांच?! भागो!!",
 "Haaf... haaf... bas kar, bhai. Main patang udaata hoon, marathon nahi daudta.": "हाफ़... हाफ़... बस कर, भाई। मैं पतंग उड़ाता हूँ, मैराथन नहीं दौड़ता।",
 "Sahab, Firki Bhai pakda gaya. Thoda saans le raha hai.": "साहब, फिरकी भाई पकड़ा गया। थोड़ा साँस ले रहा है।",
 "Pachaas crate kaanch ka manjha zabt. Is Uttarayan pe Amdavad ka aasmaan safe hai.": "पचास क्रेट काँच का मांजा ज़ब्त। इस उत्तरायण पे अमदावाद का आसमान सेफ़ है।",
 "Sir, raid mein mujhe do patang bhi mili. Saboot ke taur pe ghar le jaaun?": "सर, रेड में मुझे दो पतंग भी मिलीं। सबूत के तौर पे घर ले जाऊँ?",
 "Raju, bahut badhiya. Police ki taraf se inaam: tees hazaar rupaye.": "राजू, बहुत बढ़िया। पुलिस की तरफ़ से इनाम: तीस हज़ार रुपये।",
 "Ab sabse bada case. Purane shehar ke mandir se chaar sau saal purani murti gayab.": "अब सबसे बड़ा केस। पुराने शहर के मंदिर से चार सौ साल पुरानी मूर्ति गायब।",
 "Taala toota nahi, sir. Chor ke paas chaabi thi!": "ताला टूटा नहीं, सर। चोर के पास चाबी थी!",
 "Manek Chowk jao. Pujari ji wahin milenge. Aankh aur kaan khule rakhna.": "माणेक चौक जाओ। पुजारी जी वहीं मिलेंगे। आँख और कान खुले रखना।",
 "Beta, bhagwan ka singhasan khaali hai. Kal raat aarti ke baad sab theek tha.": "बेटा, भगवान का सिंहासन ख़ाली है। कल रात आरती के बाद सब ठीक था।",
 "Kisi pe shak hai, Pujari ji?": "किसी पे शक है, पुजारी जी?",
 "Ek seth roz aata tha. Murti ko aise dekhta tha jaise dukaan ka maal ho.": "एक सेठ रोज़ आता था। मूर्ति को ऐसे देखता था जैसे दुकान का माल हो।",
 "Chowk mein dhoondh. Chor jaldi mein the, kuch toh gira hoga.": "चौक में ढूँढ। चोर जल्दी में थे, कुछ तो गिरा होगा।",
 "Sahab, ek visiting card mila hai: Dhanraj Antiques, Kankaria.": "साहब, एक विज़िटिंग कार्ड मिला है: धनराज एंटीक्स, कांकरिया।",
 "Seth Dhanraj! Bada naam, bade haath. Saboot ke bina main haath nahi daal sakta.": "सेठ धनराज! बड़ा नाम, बड़े हाथ। सबूत के बिना मैं हाथ नहीं डाल सकता।",
 "Kankaria pahuncho. Murti ke saath uski photo chahiye.": "कांकरिया पहुँचो। मूर्ति के साथ उसकी फ़ोटो चाहिए।",
 "Ye flash kaisa? Kaun hai wahan?!": "ये फ़्लैश कैसा? कौन है वहाँ?!",
 "Seth ji, murti ke saath ek photo aur, please!": "सेठ जी, मूर्ति के साथ एक फ़ोटो और, प्लीज़!",
 "Driver! Gaadi nikaalo! Sardar Bridge, jaldi!": "ड्राइवर! गाड़ी निकालो! सरदार ब्रिज, जल्दी!",
 "Raju! Gaadi le aur peecha kar! Bridge paar gaya toh haath se gaya!": "राजू! गाड़ी ले और पीछा कर! ब्रिज पार गया तो हाथ से गया!",
 "Ruko, ruko! Gaadi ka bumper imported hai!": "रुको, रुको! गाड़ी का बंपर इम्पोर्टेड है!",
 "Aur murti chaar sau saal purani. Game over, Seth ji.": "और मूर्ति चार सौ साल पुरानी। गेम ओवर, सेठ जी।",
 "Murti mandir mein wapas. Seth Dhanraj andar. Teen case, teen level, sab band.": "मूर्ति मंदिर में वापस। सेठ धनराज अंदर। तीन केस, तीन लेवल, सब बंद।",
 "Sir, record hai! Ab toh jalebi banti hai.": "सर, रिकॉर्ड है! अब तो जलेबी बनती है।",
 "Raju. Aaj se tum sirf khabri nahi ho.": "राजू। आज से तुम सिर्फ़ ख़बरी नहीं हो।",
 "Khabri... number one. Ye lo: pachaas hazaar rupaye ka inaam, aur Crime Branch ka medal.": "ख़बरी... नंबर वन। ये लो: पचास हज़ार रुपये का इनाम, और क्राइम ब्रांच का मेडल।",
 "Thank you, sahab! Agla case kab?": "थैंक यू, साहब! अगला केस कब?",
 "Pehle jalebi.": "पहले जलेबी।",
}


def fnv(s):   # the same hash as cbHash() in index.html
    h = 2166136261
    for ch in s:
        h ^= ord(ch) & 0xffff
        h = (h * 16777619) & 0xffffffff
    return '%08x' % h


def story_lines():
    s = io.open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    seg = s[s.index("const INTRO_A=["):s.index("function buildStory(){")]
    out = []
    for who, txt in re.findall(r"\['((?:📞 )?[A-Z][^']*)','((?:[^'\\]|\\.)*)'", seg):
        who = who.replace('📞 ', '')
        if who == 'Ahmedabad Crime Branch': continue      # the opening caption is not spoken
        if (who, txt) not in out: out.append((who, txt))
    return out


def jobs():
    lines = story_lines()
    missing = [t for w, t in lines if t not in DEV]
    if missing:
        sys.exit('No Devanagari for:\n  ' + '\n  '.join(missing))
    todo, seen = [], set()
    for name, dname, fem in HEROES:                        # Raju first: his are the lines most players hear
        for who, lat in lines:
            dev = DEV[lat]
            if fem:
                for a, b, c, d in FEM: lat, dev = lat.replace(a, b), dev.replace(c, d)
            lat = re.sub(r'\bRaju\b', name, lat); dev = dev.replace('राजू', dname)
            vk = ('hf' if fem else 'hm') if who == 'Raju' else who
            key = fnv(vk + '|' + lat)
            if key in seen: continue
            seen.add(key); todo.append((key, vk, lat, dev))
    return todo


def speak(job):
    key, vk, lat, dev = job
    path = os.path.join(OUT, key + '.mp3')
    if os.path.exists(path) and os.path.getsize(path) > 1500: return key, 0, None
    vid, stab, speed = CAST[vk]
    body = {'text': dev, 'model_id': MODEL, 'voice_settings': {'stability': stab, 'similarity_boost': .78, 'style': 0, 'use_speaker_boost': True, 'speed': speed}}
    if 'v2_5' in MODEL: body['language_code'] = 'hi'
    req = urllib.request.Request('https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=%s' % (vid, FORMAT), data=json.dumps(body).encode('utf-8'),
                                 headers={'xi-api-key': os.environ['ELEVEN_KEY'], 'Content-Type': 'application/json'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                data = r.read(); cost = int(r.headers.get('character-cost') or 0)
            with open(path, 'wb') as f: f.write(data)
            return key, cost, None
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')[:300]
            if e.code in (429, 500, 502, 503) and attempt < 2: time.sleep(2 + attempt * 3); continue
            return key, 0, '%d %s' % (e.code, msg)
        except Exception as e:
            if attempt < 2: time.sleep(2); continue
            return key, 0, str(e)


def main():
    if not os.environ.get('ELEVEN_KEY'): sys.exit('Set ELEVEN_KEY first.')
    os.makedirs(OUT, exist_ok=True)
    todo = jobs(); spent = 0; errs = []
    print(len(todo), 'lines,', sum(len(j[3]) for j in todo), 'characters')
    with ThreadPoolExecutor(3) as ex:
        for key, cost, err in ex.map(speak, todo):
            spent += cost
            if err:
                errs.append((key, err))
                if 'quota' in err or err.startswith('401') or err.startswith('402'): break
    man = {}
    for key, vk, lat, dev in todo:
        p = os.path.join(OUT, key + '.mp3')
        if os.path.exists(p) and os.path.getsize(p) > 1500: man[key] = round(os.path.getsize(p) / 8000.0, 2)   # 64 kbit/s = 8000 bytes a second
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f: json.dump(man, f, separators=(',', ':'), sort_keys=True)
    # the game carries the same list, between /*CBV*/ and /*CBV-END*/ in index.html
    page = os.path.join(ROOT, 'index.html'); s = io.open(page, encoding='utf-8', newline='').read()
    s2 = re.sub(r'/\*CBV\*/.*?/\*CBV-END\*/', lambda m: '/*CBV*/' + json.dumps(man, separators=(',', ':'), sort_keys=True) + '/*CBV-END*/', s, count=1, flags=re.S)
    if s2 != s: io.open(page, 'w', encoding='utf-8', newline='').write(s2)
    print('recorded', len(man), 'of', len(todo), '- credits used this run', spent)
    for k, e in errs[:5]: print('  failed', k, e)


if __name__ == '__main__':
    main()
