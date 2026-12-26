"""words.py <scowl folder> <scowl copyright file> <wordfreq data folder> <codespell dictionary.txt>: makes src/words-en.txt and src/words-hi.txt.

English: SCOWL (Debian package scowl, /usr/share/dict/scowl), sizes 10 to 80, British and American. Hindi: wordfreq 3.1.1 from PyPI,
without the misspellings that such a list from the web contains. How common a word is comes from wordfreq for both.
Needs msgpack. The files are part of the program: run this only to renew them."""
import collections, gzip, os, re, sys, unicodedata
import msgpack

SCOWL, COPYRIGHT, FREQ, CODESPELL = sys.argv[1:5]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src')


def frequencies(name):                                                         # word -> how often, 9 = one in ten words, 1 = one in a billion
    out = {}
    for i, words in enumerate(msgpack.load(gzip.open(os.path.join(FREQ, name)), raw=False)[1:]):
        for w in words: out.setdefault(w, 9 - i / 100)
    return out


def level(z): return max(1, min(9, int((z - 1.5) * 2)))                        # 9 the, 7 people, 5 kitchen, 3 rare, 1 hardly ever


def write(name, notes, words):                                                 # one line for each level and first letter
    lines = collections.defaultdict(list)
    for w, n in words.items(): lines[-n, w[0].lower()].append(w)
    with open(os.path.join(OUT, name), 'w', encoding='utf-8', newline='\n') as f:
        for n in notes: f.write(('# ' + n).rstrip() + '\n')
        for k in sorted(lines): f.write('%d %s\n' % (-k[0], ' '.join(sorted(lines[k]))))
    print(name, len(words), 'words', os.path.getsize(os.path.join(OUT, name)), 'bytes', collections.Counter(words.values()))


# ---------- English ----------
# rare words that are nearly always a slip of the finger for a common one
SLIPS = '''fo ser som jus wether advices equipments flor waring thar clos ane abl hight udo corse collet collets compleat longe brach whish pervious
perviously worser puls pice pard pallette billon heathy intension intensionally wite eduction pase paly dorp brose alow conquerer punctuations
heder subtile miliary minium miniums stroy precess precessed precesses precessing astroid cheeper spile rememberable metics diaster yeld delate
secund succuss succussion hightest feeze curch corelation incudes indictor cerate cerates cerated adust algins algin collogue collogues detecter
decern identic transferrable anonyms lacker patten pattens technic takin vas neral phasis sematic increate unsuccess identic tabes archine
archines binominal alterative lightyear tesselate tesselation thru nite lite ens ands ifs hist nee mens womens mans childrens hes shes its' alot
wot dat dis dem wen den der ther thee thous youse yous ain aint isnt dont didnt doesnt wont cant couldnt wouldnt shouldnt wasnt werent hasnt
havent hadnt arent youre theyre weve ive youve theyve theres wheres whats thats lets heres english japan french german'''.split()                          # english, japan ...: the capital letter is missing
# words of India that English lists do not have
INDIA = '''lakh lakhs crore crores arab rupee rupees paisa paise hinglish awadhi maithili magahi haryanvi chhattisgarhi kruti khasra khatauni panchayat panchayats tehsil tehsils tehsildar taluka mandal mandals zilla zila gram
sabha mandir masjid gurudwara gurdwara dargah ghat ghats nagar ganj pur vihar marg chowk bazaar haat mela anganwadi asha sarpanch pradhan patwari
lekhpal thana chowki challan babu babus ji shri shree smt kumari sahib sahab bhai bhaiya didi baba guru gurus swami pandit maulana yojana
yojanas abhiyan adhar aadhaar aadhar vidyalaya kendriya navodaya mahavidyalaya vishwavidyalaya balika kanya shiksha sarva swachh bharat bhavan bhawan
sadan niwas kendra nigam parishad samiti sangh sangathan morcha dal lok rajya vidhan jan dhan ayushman kisan jawan dharma karma puja pooja aarti
prasad prasadam diya diyas rangoli mehndi rakhi holi diwali deepawali dussehra navratri durga ganesh ganpati chaturthi janmashtami onam pongal
baisakhi lohri eid ramadan ramzan muharram chhath makar sankranti shivratri yoga yogasana pranayama ayurveda ayurvedic unani roti rotis chapati
chapatis paratha parathas naan puri dosa dosas idli idlis vada sambar rasam biryani pulao paneer dal rajma chole chana masala masalas chai lassi
ghee dahi raita chutney achar sabzi subzi halwa kheer laddu laddus ladoo jalebi barfi gulab jamun samosa samosas pakora pakoras bhajiya kurta
kurtas pyjama pajama sari saris saree sarees salwar kameez dupatta dhoti lungi lehenga sherwani bindi bangles tilak charkha khadi jute kabaddi
kho gilli danda ludo carrom tabla sitar veena raga ragas bhajan bhajans kirtan ghazal ghazals bhangra garba kathak rickshaw rickshaws auto autos
tempo jugaad dhaba dhabas kirana wala walla tuition tuitions timepass prepone preponed eve lathi gherao bandh hartal dharna adivasi dalit dalits
upi gst pan ifsc neft rtgs imps emi kyc otp sms aiims iit iim nit upsc ssc ibps neet jee cbse icse ncert ugc ias ips bjp aap
delhi mumbai kolkata chennai bengaluru bangalore hyderabad ahmedabad pune surat jaipur lucknow kanpur nagpur indore bhopal patna vadodara
ghaziabad ludhiana agra nashik faridabad meerut rajkot varanasi srinagar aurangabad dhanbad amritsar allahabad prayagraj ranchi howrah coimbatore
jabalpur gwalior vijayawada jodhpur madurai raipur kota guwahati chandigarh solapur hubli mysore mysuru gurgaon gurugram noida aligarh jalandhar
bhubaneswar salem warangal guntur bhiwandi saharanpur gorakhpur bikaner amravati jamshedpur bhilai cuttack firozabad kochi cochin bhavnagar
dehradun durgapur asansol nanded kolhapur ajmer gulbarga jamnagar ujjain siliguri jhansi jammu mangalore erode belgaum tirunelveli gaya udaipur
muzaffarpur bhagalpur darbhanga purnia arrah begusarai katihar munger chapra sasaram hajipur siwan motihari bettiah madhubani samastipur
bihar jharkhand uttar pradesh madhya rajasthan gujarat maharashtra karnataka kerala tamil nadu andhra telangana odisha orissa bengal assam
meghalaya manipur mizoram nagaland tripura sikkim arunachal goa haryana punjab himachal uttarakhand chhattisgarh kashmir ladakh lakshadweep
puducherry andaman nicobar ganga yamuna narmada godavari krishna kaveri brahmaputra himalaya himalayas hindi urdu bengali marathi gujarati
punjabi kannada malayalam telugu odia assamese maithili bhojpuri sanskrit konkani sindhi nepali
aarav aditi aditya ajay akash akshay alok aman amit amita amitabh anand anil anita anjali ankit ankita ankur anu anuj anup anuradha anushka
aparna archana arjun arti arun aruna arvind asha ashish ashok ashwin atul avinash ayush bala balram bhanu bharat bharti bhushan chandan chandra
chetan deepa deepak deepika dev devendra dinesh divya gaurav gauri gautam geeta girish gita gopal govind gulshan hari harish harsh hemant hema
himanshu indira irfan isha ishita jagdish jaya jayant jitendra jyoti kailash kajal kamal kamala kamlesh kapil karan kartik kavita khushi kiran
kishore komal kunal kusum lakshmi lalit lata laxmi madan madhu madhuri mahendra mahesh mamta manish manisha manju manoj meena meera megha mohan
mohit monika mukesh mukta munna nandini naresh narendra naveen neelam neeraj neha nikhil nisha nitin nitish om pankaj parvati pawan pooja
prabhat pradeep prakash pramod pranav prashant pratibha praveen preeti prem priya priyanka puneet pushpa rachna radha raghav rahul raj raja
rajat rajeev rajendra rajesh rajiv rajkumar raju rakesh ram rama raman ramesh rani ranjan rashmi ravi ravindra rekha renu reshma ritu riya rohan
rohit roshan ruchi sachin sahil sandeep sandhya sangeeta sanjay sanjeev santosh sarita sarla satish saurabh savita seema shalini shankar shanti
sharad shashi shikha shilpa shiv shiva shivam shobha shreya shubham shweta shyam simran sita smita sneha sohan sonal sonia sonu srinivas subhash
sudha sudhir sujata suman sumit sunil sunita suraj surendra suresh sushil sushma swati tanvi tarun uma umesh usha vandana varsha varun vijay
vikas vikram vimal vimla vinay vineet vinod vipin virendra vishal vishnu vivek yash yogesh yogendra
agarwal aggarwal ahmed ansari bajaj banerjee bhatt bhattacharya bose chatterjee chaudhary chauhan chopra choudhary das desai deshmukh dey dixit
dubey dutta gandhi ganguly ghosh gill goel gowda goyal gupta iyer jadhav jain jha joshi kapoor kaul kaur khan khanna kulkarni kumar mahajan
malhotra mehra mehta menon mishra mittal modi mukherjee naidu nair nayak nehru pandey pandya parmar patel pathak patil pawar pillai prasad
rana rao rathore rathod rawat reddy roy saha sahu saxena sen seth shah shaikh sharma shastri shetty shinde shukla siddiqui singh sinha soni
srivastava subramaniam tagore tandon thakur thapar tiwari trivedi tripathi tyagi upadhyay varma verma vyas yadav
app apps email emails internet online offline website websites wifi smartphone smartphones whatsapp facebook instagram youtube google gmail
chatgpt gemini claude blog blogs selfie selfies covid lockdown podcast podcasts startup startups ok okay cafe cafes'''.split()


def english():
    z = frequencies('large_en.msgpack.gz')
    wrong = {l.split('->')[0] for l in open(CODESPELL, encoding='utf-8')}
    words = {}
    for f in sorted(os.listdir(SCOWL)):
        m = re.match(r'(?:english|(?:british|british_z|american|canadian|australian)(_variant_1)?)-(words|upper|proper-names|contractions|abbreviations)\.(\d+)$', f)
        if not m or int(m[3]) > (55 if m[1] else 80): continue
        for w in open(os.path.join(SCOWL, f), encoding='utf-8').read().split('\n'):
            if not re.fullmatch("[A-Za-z\u00C0-\u00FF]+(?:'[a-z]+)?", w) or w.endswith("'s") or w in SLIPS: continue
            if int(m[3]) > 70 and (z.get(w.lower(), 0) < 2.3 or w in wrong): continue      # the rare words only when they are met on the web, and not as misspellings
            if m[2] == 'proper-names': w = w.lower()                            # people: known in any case, but never a suggestion
            n = 0 if m[1] or m[2] == 'proper-names' or w.lower() not in z else level(z[w.lower()])
            for v in {w, unicodedata.normalize('NFD', w).encode('ascii', 'ignore').decode()}: words[v] = max(n, words.get(v, 0))         # café, cafe
    for w in [w for w in words if w != w.lower() and w.lower() in words]: del words[w]       # Day is known when day is
    low = {w.lower() for w in words}
    for w in INDIA:
        if w not in low: words[w] = 0; low.add(w)
    # names and words that are too new for the list; not the misspellings that are common on the web
    for w, q in z.items():
        if q >= 2.5 and w not in low and w not in SLIPS and w not in wrong and re.fullmatch('[a-z]{3,}', w): words[w] = 0
    write('words-en.txt', [
        'English words, British and American, for the spelling checker of Page Setter. The figure at the start of a line says how common its words are:',
        '9 very common ... 1 rare; 0 a word that is right, but never a suggestion. Made by tests/words.py from these sources:',
        '1. SCOWL by Kevin Atkinson, http://wordlist.aspell.net (sizes 10 to 80, changed: rare words only when wordfreq has them, possessives and some rare words left out, words of India added).',
        '2. wordfreq 3.1.1 by Robyn Speer, https://github.com/rspeer/wordfreq: how common a word is, and some names. Its data come from Google Books Ngrams',
        '   (http://books.google.com/ngrams), the Leeds Internet Corpus, Wikipedia, ParaCrawl, OpenSubtitles (http://www.opensubtitles.org) and the freely',
        '   available SUBTLEX lists of Marc Brysbaert et al.; licence CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/',
        '3. codespell, https://github.com/codespell-project/codespell (CC BY-SA 3.0): which words from the web are misspellings and must stay out.',
        'This file is under CC BY-SA 4.0 too. The notice of SCOWL:', ''] + open(COPYRIGHT, encoding='utf-8').read().rstrip().split('\n') + [''], words)


# ---------- Hindi ----------
SIGNS = {'\u095c': 'ड\u093c', '\u095d': 'ढ\u093c', '\u0958': 'क\u093c', '\u0959': 'ख\u093c', '\u095a': 'ग\u093c', '\u095b': 'ज\u093c', '\u095e': 'फ\u093c'}
# misspellings in the list from the web; the checker finds the right word by itself
WRONG = '''मे मै हमे जिसमे मैने तुम्हे शुरु रूपए रूपये हू पुरे उन्होने जरुरत उसमे उन्हे जरुरी शुरूआत विडियो दुसरे गुरू तु जरुर हिंदु हिन्दु हिंदुओ वहा क्योकि दुनियां इसमे
रुप मुर्ख पुन नहि पुरूष बाकि मेने विरूद्ध इन्हे हुं जहा मुह यहा रूचि एंव स्वरुप राजनीती बाते उनमे बिच आंखे आँखे जिनमे जिन्होने जिन्हे हैः इन्होने भुल पुरा निचे छुट राष्ट्रिय कोन
पुरूषों जाऊ तुने कहि प्राय रूपया शुरूआती एव संभवत स्वत प्रभू होंठो देखि खबरे लडकिया घरेलु मिडिया अभि भि कारन दुरी राजनितिक स्वंय रूक धुप गाव ईट उन्होनें पूर्णत महिने लेकीन
दुरूपयोग मेडम बिमारी बाबु पुछा जायेगे होगें नहिं आंकलन पहुच जेसे पहुचाने सूचि चीजे हांथ तिन क्युकी हसी गावों स्कुल कीया ग्रूप फिल्मे पिछे लागु तूझे हमेसा सुचना हौंसला राशी
आखें दिवार जेसी आपकों जागरुकता मुहं अप्रेल पुर्व रुसी भारतियों कंप्युटर पहुचे शांती उमीद गेंहू नीव इंजिनियर इत्यादी अधिकारीयों दुसरा सामान्यत मंहगाई पहुचने मंे दुकाने अरूण
आखों दुसरी स्थिती सुरु धुंआ कहुं पैट्रोल पत्नि कांग्रेश पंहुचा सक्रीय डिजीटल खुबसूरत प्रशाशन आतंरिक भूमी ताकी जबकी सिह मूलत करेगे मुख्यत योनी पुजा यंहा वस्तुत रात्री दिल्लीः
सहमती समाधी मैनें युनाइटेड ऊची रावन परिक्षण सरंक्षण रूकने क्यूकी श्रोत श्रीमति यहॉं यहॉ कोनसे मूर्ती दुसरो हेतू पहलु मूह जैल दुर विकाश बहूत शर्ते जूनून घुमने रुस करू
युनिवर्सिटी सिमित क्योंकी शुरूवात शुरुवात बिमारियों किताबे पेसो मालुम निति सामिल भुखे मुहीम रूके पिने मुल्य पंसद सड़के सिखने संबध गुरूदेव बिंदू प्रदुषण प्रतिक कवी सिहं
ईधन तुंरत विज्ञानं कुच हुकुमत महिना तकनिकी ढ़ंग हालाकि सांसे शुन्य तस्वीरे चालु दृष्टी सबंध सोंच हैैं हैै गवां ट्रेक्टर सुरत प्रैस जंहा व्यक्ती केसे लोंग रूकती दिनाक आखे ढ़ेर
संबधित निंद दुध निरिक्षण करुंगा करुँगा जिन्होनें जागरुक सामुहिक पड़ौसी विधी मोदि तरंगे संसोधन खुब सांय प्रसिद्धी महगाई प्रशन गावं मंत्रि रूकावट मंहगा रुम क्षैत्र कुंए ऋतू
सिचाई हूए अोर अनुरुप गुगल अमेरीका मंत्रीमंडल पहुची विपरित समुंद्र जाएगें सयुंक्त यदी लीया रूझान करूणा हिंदूओं नोकरी दोरान जाएगे माहोल शाषित पुरूस्कार पुरुस्कार दारु
श्रद्धांजली पहुचा ऑफीस काग्रेस धर्मं बूंदे रूकी कुरूक्षेत्र तारिख कानपूर पाच वेसे रूका खिलोने लड़किया लडको आंतकी केंद्रिय कोशिस गुरूवार गुरूग्राम कहानिया हमेंशा
कृप्या स्तिथि नुक्सान मुस्लमान संपति उदघाटन अंतराष्ट्रीय जबाब धोका अदभुत झूट दवाब अछि कुते धन्यबाद धन्यवाद् जबाव ग्यान प्रसिद्द उदेश्य द्धारा दबाब ब्राहमण विशवास ह्त्या
बिकास स्तिथ युध्द पिछ्ले कुच्छ विशिष्ठ स्वास्थय दवारा बाबजूद बर्ष वरिष्ट उत्पति जयादा आवश्यक्ता उलंघन व्यस्क सदभावना छतीसगढ़ सदभाव समज आझादी ब्यान चकर कुता शक्श
बजह बिनोद बिक्रम सकत कृष तत्र बडे़ बडी़ बडा़ ी ै ़ ः ् श् शत् ह् बे् तुम् मेंं हैंं हंम करेगें देगें लेगें जायेगें थें नें करतें सकतें जातें होतें कहतें देतें बारें हमनें साथ् थोडी थोडा थोडे
रहै करै कों सें सै कै तै नै पै गै लै तौ जौ मौ कौ हौ रौ हें अस्पताल् हॉस्पीटल परिक्षा परीक्षाए अध्यन शिक्षीत जींदगी जिंदगि मज़बुत मजबुत बिल्कूल बिलकूल रासायनीक वैज्ञानीक सामाजीक
धार्मीक आर्थीक एतिहासिक ऐतिहासीक सप्ताहिक साप्ताहीक प्राकृतीक प्रारंभीक माध्यमीक नागरीक चुनोती चुनौति उपस्थिती परिस्थिती परीस्थिति प्रस्थिति अनुमती सहानुभूती संस्कृती प्रकृती
संपत्ती विपत्ती उन्नती प्रगती जाती नीती रीती शक्ती भक्ती मुक्ती युक्ती उक्ती वृद्धी बुद्धी सिद्धी शुद्धी समृद्धी अवधि़ सिखना क्यूंकि उज्जवल हिंदुओ सकत
मे मै नही नहि नहिं क्योकि क्युकि क्यूकि क्युंकि उन्होने उन्होनें इन्होने इन्होनें जिन्होने जिन्होनें मैने मैनें हू यहा जहा वहा तुम्हे उन्हे इन्हे जिन्हे हमे पाच आर्शीवाद आशिर्वाद कवियत्री उज्वल अत्याधिक पुज्य पूज्यनीय प्रदर्शिनी श्रीमति परिक्षा निरिक्षण अनुग्रहित कृप्या स्वास्थ प्रशंशा अध्यन बिमार बिमारी बिमारियों पत्नि प्रतिक्षा गृहणी शताब्दि ऊपरोक्त रचियता पैत्रिक सप्ताहिक समाजिक परिवारिक संसारिक ब्रम्हा ब्राम्हण विध्यालय विधालय विधार्थी विध्यार्थी शांती शान्ती शक्ती भक्ती व्यक्ती संस्कृती प्रकृती स्थिती परिस्थिती रात्री दिपावली दिपक प्रतीदिन अतिथी प्रतिनिधी रूपया रूपये रूपए रूपयों जरुर जरुरत जरुरी शुरु शुरूआत पुछा पुछना पुछता दुध सुर्य पुर्व पुर्ण मुर्ति भुमि भुमिका किजिए किजिये दिजिए दिजिये लिजिए लिजिये राजनिति राजनिती पिछे निचे चिज जिवन शरिर गरिब करिब तारिख नजदिक ठिक महिना महिने महिनों संगित विपरित तकनिक द्वितिय भारतिय विग्यान ग्यान आग्या उदाहरन वातावरन आवस्यक अवस्य दुनियाँ दुनियां उसमे इसमे जिसमे किसमे उनमे इनमे जिनमे सबमे आपमे मुझमे नौकरीयाँ नौकरीयां लड़कीयाँ लड़कीयां लड़कीयों विद्यार्थीयों कर्मचारीयों अधिकारीयों नदीयों नदीयाँ साथीयों आदमीयों कहानीयाँ कहानीयां खिलाड़ीयों बेटीयों बेटीयाँ गाड़ीयाँ गाड़ीयों'''.split()
KEEP = set('जाती बड पैड बेड हैड लोड कोड बैड एड मोड रोड गुड मूड बोर्ड गार्ड कार्ड रिकॉर्ड'.split())  # right after all: jaati hai, bed, pad ...

# everyday words that the list does not have: verbs, from which the checker makes the other forms, and the rest
VERBS = '''बैठाना बिठाना दौड़ाना भगाना कूदना नचाना बजना लिखाना लिखवाना चाहना मिलवाना रखवाना भिजवाना छूटना छुड़ाना जुटना मोड़ना मुड़ना फोड़ना फूटना कटना कटवाना
बंटना बंटवाना बिगड़ना बिगाड़ना सुधरना निकलवाना डलवाना पकड़वाना पकना बुझना बुझाना धुलना धुलवाना नहलाना पोंछना झाड़ना बिकना गंवाना लड़ाना मरवाना जिताना
हंसाना रुलाना रुकवाना ठहरना थकना थकाना सजाना सिलना सिलवाना बोना उगना उगाना सींचना फलना फूलना खिलना मुरझाना सूखना सुखाना भीगना भिगोना बरसना गरजना
चमकाना टपकना डूबना डुबोना डुबाना रेंगना चबाना निगलना उगलना चखना सूंघना छिपना छुपना छीनना झपटना खिंचना खिंचवाना धकेलना ढकेलना धंसना फंसना फंसाना उछलना
उछालना लटकना लटकाना लगवाना हटवाना बदलवाना पलटना उलटना घुमाना फिरना फिराना लौटाना गुजारना बीतना कांपना डराना घबराना शर्माना शरमाना झगड़ना चीखना
पुकारना फुसफुसाना बड़बड़ाना गुनगुनाना गिनना गिनाना गिनवाना नापना तोलना तौलना मापना भरवाना खुलवाना बंधना बंधवाना लपेटना समेटना सिमटना बिखरना बिखेरना
फैलना सिकुड़ना पिघलना पिघलाना उबलना उबालना भूनना तलना छानना पीसना पिसना गूंधना गूंथना बेलना परोसना सौंपना स्वीकारना नकारना ठुकराना संभलना टलना बहकना
बहकाना भटकाना अटकना अटकाना झटकना पटकना खटखटाना थपथपाना सहलाना तड़पना तरसना ललचाना फुसलाना मनवाना छपना छापना छपवाना चिपकना चिपकाना घिसना रगड़ना
खुजलाना नोचना कुचलना रौंदना दबना ढकना ढंकना ओढ़ना पहनाना उधेड़ना बुनना कातना रंगना रंगवाना पोतना लीपना खोदना खुदना खुदवाना गाड़ना उखाड़ना उखड़ना ढहना
ढहाना गलना गलाना सड़ना सड़ाना बसाना उजड़ना उजाड़ना टहलना सरकना खिसकना खिसकाना फिसलना लुढ़कना लुढ़काना हिलना डोलना झूलना झुलाना झुकाना तनना तानना
टकराना भिड़ना भिड़ाना घेरना घिरना निपटाना निबटना निबटाना जूझना उलझना उलझाना सुलझना सुलझाना परखना जांचना आंकना भांपना ताकना झांकना घूरना निहारना
चिढ़ना चिढ़ाना कोसना धिक्कारना नवाजना पूजना जपना छंटना छांटना ठगना लूटना लुटना लुटाना दागना टांगना टंगना मंगाना मंगवाना उबारना उबरना उभरना उभारना
संवारना संवरना निखरना निखारना पनपना पसरना पसारना चुनवाना चुराना चुकना चूकना ठोकना ठूंसना ठानना पलना पोसना संजोना पिरोना टटोलना कुरेदना भड़कना भड़काना
धड़कना सुलगना सुलगाना दहकना महकना चहकना फड़फड़ाना लड़खड़ाना डगमगाना जगमगाना टिमटिमाना मुस्कुराना मुस्कराना लहराना लहलहाना मंडराना कतराना हिचकना
हिचकिचाना सकुचाना इतराना तिलमिलाना छटपटाना बौखलाना झुंझलाना झल्लाना कराहना हांफना ऊंघना जगना सुलाना लिटाना लेटना टिकना टिकाना अड़ना अड़ाना धराना
थामना थमना बरतना सिमटाना खपना खपाना उकसाना उकेरना दुहराना ढालना ढलना ढोना थोपना थूकना पटाना पाटना पिटना पिटवाना पोसाना फटना फाड़ना फुलाना बिछाना
बिछना बिछड़ना बिलखना बुदबुदाना भेंटना मचना मथना मलना मिटना मूंदना मोहना रचाना रटना रमना रूठना लजाना लादना लदना लांघना लिपटना लिपटाना सधना सेंकना
सुस्ताना हड़पना हांकना'''.split()
MORE = '''बस्ता श्यामपट्ट गृहकार्य उत्तरपुस्तिका नागरिकशास्त्र प्रार्थनापत्र क्रियाविशेषण लोकोक्ति लोकोक्तियां प्रधानाचार्या भवदीय भवदीया खरबूजा पत्तागोभी
पराठा मिठाइयां जौ रसोइया मूर्तिकार भांजा रसोईघर स्नानघर तौलिया मोजा मोजे फेफड़ा बृहस्पतिवार भादो अगहन तेईस सत्ताईस अट्ठाईस उनतीस इकतीस बत्तीस तैंतीस
चौंतीस छत्तीस सैंतीस अड़तीस उनतालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास इक्यावन बावन तिरेपन चौवन पचपन सत्तावन
अट्ठावन उनसठ इकसठ बासठ तिरेसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी इक्यासी
बयासी तिरासी पचासी छियासी सत्तासी अट्ठासी नवासी इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे दसवां पौना तिगुना चौगुना
खुरदरा उथला संकरा दुबला तिकोना हंसमुख अप्रसन्न परिश्रमी अनुशासनहीन राष्ट्रगीत अर्धवार्षिक अंतः यथाशीघ्र निम्नांकित स्की बोटिंग आईईडी युद्धक अनिवासी
अपारदर्शी अविकसित हौवा जुगत बेजा मौजूं दहाई सुरम्य प्रत्यारोपित आप्रवासी आप्रवासन फिसलन पकौड़ी कचौड़ी बखेड़ा हवालात हाशिया जालसाज बटेर सीमर कपलिंग
स्ट्रेचर स्वीपर राइडर रेलिंग ट्यूबर कोरमा गांधार पसारा छायांकन मुद्रक अनुक्रमणिका परिशिष्ट उपसंहार प्रश्नावली आरेख कार्यवृत्त कार्यसूची अनुस्मारक
शपथपत्र खाताधारक अंकेक्षण क्रेता'''.split()


def plain(w):                                                                   # as in Spelling.cs: one form for spellings that are all right
    w = re.sub('[ङञणनम]्(?=[क-घच-झट-ढत-धप-भ])', 'ं', ''.join(SIGNS.get(c, c) for c in w.replace('\u200c', '').replace('\u200d', '')))
    w = re.sub('([कखगजफ])\u093c', '\\1', w.replace('ँ', 'ं'))
    return re.sub('(?<=[^्])य([ेी])', lambda m: 'ए' if m[1] == 'े' else 'ई', w)


def hindi():
    wrong = {plain(w) for w in WRONG if w not in KEEP}
    z = {}
    for w, q in frequencies('small_hi.msgpack.gz').items():                     # the most common one first
        w = ''.join(SIGNS.get(c, c) for c in w.replace('\u200c', '').replace('\u200d', ''))
        if re.fullmatch('[\u0905-\u0914\u0915-\u0939][\u0901-\u0963\u0970-\u097F]*', w) and plain(w) not in wrong: z.setdefault(plain(w), (w, q))
    for w in list(z):                                                           # a ड that should be ड़, a word that starts with ड़
        dotted = w[0] + re.sub('([डढ])(?!\u093c)', '\\1\u093c', w[1:])
        if w[1:2] == '\u093c' and w[0] in 'डढ' or w not in KEEP and dotted != w and z.get(dotted, (0, 0))[1] > z[w][1]: del z[w]
    for w in VERBS: z.setdefault(plain(w), (w, 3.2))
    for w in MORE: z.setdefault(plain(w), (w, 2.7))
    write('words-hi.txt', [
        'Hindi words for the spelling checker of Page Setter. The figure at the start of a line says how common its words are: 9 very common ... 1 rare.',
        'Made by tests/words.py from wordfreq 3.1.1 by Robyn Speer, https://github.com/rspeer/wordfreq (changed: misspellings left out, some everyday words added).',
        'Its data come from Wikipedia, OpenSubtitles (http://www.opensubtitles.org), ParaCrawl and other texts from the web.',
        'Licence of the data and of this file: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/'], {w: level(q) for w, q in z.values()})


english()
hindi()
