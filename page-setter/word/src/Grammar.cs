// The grammar checker for English, Hindi and Hinglish (Hindi in English letters). It works on this computer, without the
// internet. It knows the mistakes that the words themselves give away, and says nothing where a sentence could be right.
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace PageSetter
{
    /// <summary>One mistake in a paragraph.</summary>
    sealed class Slip
    {
        public readonly string Wrong, Right, Why;                               // for the list: with the words around it, so that it can be understood
        public readonly string Old, New;                                        // the words that change, and what they become
        public readonly int At;                                                 // where those start in the paragraph
        public readonly bool Sure;                                              // no other correction is likely

        public int End { get { return At + Old.Length; } }

        readonly int start;                                                     // of Wrong

        public Slip(int at, string wrong, string right, string why, bool sure)
        {
            start = at; Wrong = wrong; Right = right; Why = why; Sure = sure;
            int a = 0, z = 0, most = Math.Min(wrong.Length, right.Length);
            while (a < most && wrong[a] == right[a]) a++;
            while (z < most - a && wrong[wrong.Length - 1 - z] == right[right.Length - 1 - z]) z++;
            while (!Edges(wrong, a, z) || !Edges(right, a, z)) if (a > 0 && !(Edge(wrong, a) && Edge(right, a))) a--; else z--;         // whole words
            while (wrong.Length == a + z || right.Length == a + z)              // never nothing: Word changes a word more safely than it puts one in or takes one out
                if (a > 0) do a--; while (!Edge(wrong, a)); else do z--; while (!Edge(wrong, wrong.Length - z));
            At = at + a; Old = wrong.Substring(a, wrong.Length - z - a); New = right.Substring(a, right.Length - z - a);
        }

        /// <summary>Wrong or Right without what comes long before the change.</summary>
        public string Short(string text) { int a = At - start; for (int words = 0; a > 0; a--) if (text[a - 1] == ' ' && ++words > 2) break; return text.Substring(a); }

        /// <summary>The same one after something before it became longer or shorter.</summary>
        public Slip Moved(int by) { return new Slip(start + by, Wrong, Right, Why, Sure); }

        /// <summary>This one and another that touches it, in one: "freind ," becomes "friend,". Where both change the same word, only this one: the other comes at the next look, if it is still there.</summary>
        public Slip And(Slip b)
        {
            int k = b.At - start;
            if (!There(Right, k, b.Old)) k += Right.Length - Wrong.Length;
            if (b.End > End || !There(Right, k, b.Old) || !Edges(Right, k, Right.Length - k - b.Old.Length)) return this;
            return new Slip(start, Wrong, Right.Substring(0, k) + b.New + Right.Substring(k + b.Old.Length), Why == b.Why ? Why : Why + ", " + b.Why, Sure && b.Sure);
        }

        static bool There(string s, int at, string part) { return at >= 0 && at + part.Length <= s.Length && string.CompareOrdinal(s, at, part, 0, part.Length) == 0; }

        static bool Edges(string s, int a, int z) { return Edge(s, a) && Edge(s, s.Length - z); }

        static bool Edge(string s, int i) { return i <= 0 || i >= s.Length || !Grammar.Letter(s[i - 1]) || !Grammar.Letter(s[i]); }
    }

    static class Grammar
    {
        // ---------- words ----------
        // verbs whose past does not end in -ed: base, past, participle; + doubles the last letter: get, getting
        const string irregular = "have had had,do did done,go went gone,see saw seen,come came come,take took taken,give gave given,get+ got got,make made made,know knew known,think thought thought,say said said,tell told told," +
            "find found found,leave left left,feel felt felt,keep kept kept,lose lost lost,meet met met,pay paid paid,send sent sent,speak spoke spoken,sleep slept slept,stand stood stood,sell sold sold,run+ ran run,begin+ began begun," +
            "drink drank drunk,forget+ forgot forgotten,hear heard heard,hold held held,teach taught taught,win+ won won,understand understood understood,break broke broken,choose chose chosen,drive drove driven,fall fell fallen," +
            "fly flew flown,grow grew grown,throw threw thrown,wear wore worn,wake woke woken,sing sang sung,swim+ swam swum,ride rode ridden,rise rose risen,steal stole stolen,shake shook shaken,hide hid hidden,freeze froze frozen," +
            "draw drew drawn,become became become,eat ate eaten,write wrote written,buy bought bought,bring brought brought,catch caught caught,fight fought fought,build built built,spend spent spent,lend lent lent,sit+ sat sat," +
            "put+ put put,cut+ cut cut,read read read,let+ let let,set+ set set,hit+ hit hit,hurt hurt hurt,cost cost cost,shut+ shut shut,lead led led,dig+ dug dug,hang hung hung,shoot shot shot,shine shone shone,sweep swept swept," +
            "tear tore torn,bite bit bitten,blow blew blown,feed fed fed,seek sought sought,forgive forgave forgiven,stick stuck stuck,strike struck struck,swear swore sworn,lay laid laid,lie lay lain,mean meant meant,deal dealt dealt";
        const string regular = "play work want need like love live look ask help call try use start turn show move believe happen talk stay open close walk watch follow learn change stop+ plan+ study enjoy finish wait cook clean wash visit travel+ " +
            "arrive reach return receive decide agree explain discuss answer listen speak laugh cry smile dance jump climb carry push pull pick drop+ shop+ chat+ marry die kill save share join add allow appear apply attend avoid belong bother " +
            "breathe care celebrate check collect compare complain complete consider contain continue control+ copy count cover create cross damage deliver depend describe deserve destroy develop disappear earn end enter exercise exist expect " +
            "fail fear fill fix forward gain guess hate hope hurry imagine improve include increase inform introduce invite knock launch lift lock manage matter mention miss notice obey offer order own paint park pass permit+ practise " +
            "prefer+ prepare pray press promise protect prove provide publish punish raise realise realize refer+ refuse regret+ relax remain remember remind remove repair repeat reply report request require rescue respect rest retire search " +
            "seem serve shout smell sound spell suffer suggest suppose surprise taste teach test thank touch train translate treat trust type understand unite vote warn waste welcome wish wonder worry admire admit+ advise appreciate arrange " +
            "borrow burn greet handle hug+ insist joke judge kick kiss lack land lean measure obtain occur+ pack perform please pour print produce pronounce remark sail settle shave slip+ solve spill stare submit+ " +
            "step+ store succeed support tie trap+ wander weigh whisper wipe yell bow boil bake blame beg+ bless attack accept act rain snow";
        // things that are counted; the plural only where it is not made with -s
        const string things = "animal answer apple area article artist author baby bag ball bank bird boat book bottle box boy brother building bus car card cat chair chapter child:children city class club coin college colour color company computer country " +
            "course cow cup customer daughter day decision difference dish doctor document dog dollar door dream dress driver egg elephant employee engineer event exam example eye fact factor factory family farmer festival field file film finger flower " +
            "foot:feet friend game garden girl glass goal group guest habit hand hobby holiday hospital hotel hour house idea insect island item job key king knife:knives lake language law lawyer leader leaf:leaves lesson letter library lion machine " +
            "man:men manager map market match meal meeting member message method mile minute mistake monkey month mother father mountain movie museum name nation neighbour neighbor newspaper novel nurse office officer option page painting parent part " +
            "partner party passenger pen pencil person:people phone photo:photos picture place plane planet plant plate player poem point politician pot problem product project question reason region river road room rule rupee scientist school season " +
            "sentence shirt shoe shop singer sister skill soldier son song star station step story street student subject table task teacher team temple thing ticket tiger tool tourist town toy train tree trip truck uncle university vehicle village " +
            "visitor wall week wife:wives window winner woman:women word worker writer year";

        // Words that are always wrong, each with the right one (? another one is possible too). Only what the dictionary, Spelling.cs, does not find or is not sure about.
        const string misspelt = "untill until,wich which,teh the,thier their,collegue colleague,embarass embarrass,happend happened,happyness happiness,realy really,rember remember,suprise surprise,studing studying,speach speech," +
            "thankfull thankful,usefull useful,carefull careful,helpfull helpful,powerfull powerful,peacefull peaceful,wierd weird,alot a lot,allright all right,amoung among,bcoz because,becoz because," +
            "calender calendar,childrens children,develope develop,eigth eighth,finaly finally,fourty forty,ninty ninety,generaly generally,harrass harass,heighth height,mispell misspell,neice niece," +
            "particulary particularly,payed paid,peice piece,persue pursue,practicle practical,preceeding preceding,promiss promise,questionaire questionnaire,rehersal rehearsal,repitition repetition,sieze seize," +
            "souvenier souvenir,goverments governments,tounge tongue,twelth twelfth,wellcome welcome,whereever wherever,potatos potatoes,tomatos tomatoes,plz please,pls please,thanx thanks,thnx thanks,gud good," +
            "abt about,incase in case,infact in fact,inspite in spite,infront in front,inorder in order,atleast at least,atlast at last,aswell as well,noone no one,thankyou thank you,ofcourse of course," +
            "anyother any other,upto up to,wasnt wasn't,was'nt wasn't,were'nt weren't,is'nt isn't,are'nt aren't,did'nt didn't,does'nt doesn't,do'nt don't,has'nt hasn't,have'nt haven't,had'nt hadn't,could'nt couldn't,would'nt wouldn't,should'nt shouldn't,ca'nt can't,wo'nt won't,cant can't,thats that's,whats what's,theres there's,im I'm,ive I've,youre you're,theyre they're,informations information,furnitures furniture," +
            "equipments equipment,luggages luggage,homeworks homework,sceneries scenery,knowledges knowledge,advices advice,machineries machinery,softwares software,feedbacks feedback,datas data,womens women's," +
            "mens men's,oxes oxen,sheeps sheep,deers deer,mouses mice,bestest best,goodest best,gooder better,worser worse,costed cost,wat what,coz because,frnd friend,frnds friends,thx thanks,tht that," +
            "enuf enough,gonna ?going to,wanna ?want to,gotta ?have to,musn't mustn't,hte the,adn and,nad and,taht that,yuo you,ahve have,waht what,jsut just,whcih which,hvae have,knwo know,konw know,kown known,shoudl should," +
            "woudl would,coudl could,dem them,luv love";

        const string hindiSpelling = "मे में,मै मैं,मैने मैंने,मैनें मैंने,नहि नहीं,हू हूँ,हुं हूँ,हु हूँ,हें हैं,कहि कहीं,एंव एवं,क्युकि क्योंकि,क्यूकि क्योंकि,क्युकी क्योंकि," +
            "क्यूकी क्योंकि,क्युंकि क्योंकि,क्यूंकि क्योंकि,क्यूँकि क्योंकि,उमीद उम्मीद,मंे में,यहॉ यहाँ,मूह मुँह,मुह मुँह,शुरूवात शुरुआत,शुरुवात शुरुआत,गवां गँवा," +
            "आखे आँखें,बाते बातें,बूंदे बूँदें,स्तिथि स्थिति,स्तिथ स्थित,संपति संपत्ति,सम्पति सम्पत्ति,झूट झूठ,अछा अच्छा,अछि अच्छी,अछी अच्छी,अछे अच्छे,कुता कुत्ता," +
            "कुते कुत्ते,चकर चक्कर,ग्यान ज्ञान,विग्यान विज्ञान,आग्या आज्ञा,द्धारा द्वारा,कुच्छ कुछ,कुच कुछ,उलंघन उल्लंघन,समज समझ,शक्श शख्स,आझादी आज़ादी,पेसो पैसों," +
            "आपकों आपको,भारतियों भारतीयों,हिंदूओं हिंदुओं,लडको लड़कों,अोर और,लीया लिया,नीती नीति,जायेगे जाएँगे,जाएगे जाएँगे,करेगे करेंगे,लेगें लेंगे,करतें करते," +
            "होतें होते,जातें जाते,बारें बारे,करै करें,आर्शीवाद आशीर्वाद,उज्वल उज्ज्वल,पूज्यनीय पूजनीय,अनुग्रहित अनुगृहीत,गृहणी गृहिणी,पैत्रिक पैतृक," +
            "संसारिक सांसारिक,ब्रम्हा ब्रह्मा,ब्राम्हण ब्राह्मण,विधालय विद्यालय,विधार्थी विद्यार्थी,स्वास्थ स्वास्थ्य,नही नहीं,यहा यहाँ,जहा जहाँ,वहा वहाँ,हमे हमें," +
            "पाच पाँच,रूपयों रुपयों,दुध दूध,चिज चीज,ठिक ठीक,किसमे किसमें,सबमे सबमें,नदीयाँ नदियाँ,समाजिक सामाजिक,रुप रूप,मेने मैंने,बिच बीच,भुल भूल,छुट छूट," +
            "जाऊ जाऊँ,होंठो होठों,स्वंय स्वयं,रूक रुक,धुप धूप,गाव गाँव,होगें होंगे,तिन तीन,हसी हँसी,मुहं मुंह,गेंहू गेहूं,सुरु शुरू,धुंआ धुआँ,पंहुचा पहुँचा," +
            "सिह सिंह,यंहा यहाँ,ऊची ऊँची,दुसरो दूसरों,जैल जेल,रुस रूस,करू करूँ,पंसद पसंद,सिखने सीखने,सिहं सिंह,ईधन ईंधन,तुंरत तुरंत,सांसे साँसें,हैैं हैं," +
            "जंहा जहाँ,रूकती रुकती,खुब खूब,प्रशन प्रश्न,गावं गाँव,मंहगा महंगा,रुम रूम,कुंए कुएँ,ऋतू ऋतु,हूए हुए,जाएगें जाएँगे,सयुंक्त संयुक्त,यदी यदि,आंतकी आतंकी," +
            "अंतराष्ट्रीय अंतर्राष्ट्रीय,धोका धोखा,अदभुत अद्भुत,दवाब दबाव,जबाव जवाब,उदेश्य उद्देश्य,युध्द युद्ध,दवारा द्वारा,उत्पति उत्पत्ति,जयादा ज्यादा," +
            "छतीसगढ़ छत्तीसगढ़,सदभाव सद्भाव,बजह वजह,बडे़ बड़े,बडी़ बड़ी,बडा़ बड़ा,मेंं में,हैंं है,हंम हम,करेगें करेंगे,देगें देंगे,जायेगें जाएँगे,थें थे,नें ने," +
            "रहै रहे,कों को,सें से,बिलकूल बिलकुल";

        // Every word with what it can be, and every verb, thing and helping verb with all its forms:
        // b go, s goes, p went, q gone, g going; n book, m books; o is, l are
        static readonly Dictionary<string, Dictionary<char, string>> words = new Dictionary<string, Dictionary<char, string>>(), forms = new Dictionary<string, Dictionary<char, string>>();
        static readonly Dictionary<string, string> spelling = new Dictionary<string, string>();

        /// <summary>Learns one verb or thing; kinds says what each of its words is.</summary>
        static void Learn(string kinds, params string[] all)
        {
            string key = kinds + all[0];
            if (forms.ContainsKey(key)) return;
            forms[key] = new Dictionary<char, string>();
            for (int i = 0; i < all.Length; i++)
            {
                forms[key][kinds[i]] = all[i];
                if (!words.ContainsKey(all[i])) words[all[i]] = new Dictionary<char, string>();
                if (!words[all[i]].ContainsKey(kinds[i])) words[all[i]][kinds[i]] = key;
            }
        }

        static void Learn()
        {
            foreach (string v in (irregular + "," + regular.Replace(' ', ',')).Split(','))
            {
                string[] f = v.Split(' ');
                string b = f[0].TrimEnd('+'), stem = b == f[0] ? b : b + b[b.Length - 1], cut = b.Substring(0, b.Length - 1);
                bool e = b.EndsWith("e"), y = Ends(b, 'y');
                string past = f.Length > 1 ? f[1] : e ? b + "d" : y ? cut + "ied" : stem + "ed";
                if (f.Length > 1) Never(e ? b + "d" : y ? cut + "ied" : stem + "ed", past);          // goed: went
                Learn("bspqg", b, b == "have" ? "has" : Add(b), past, f.Length > 2 ? f[2] : past, (b.EndsWith("ie") ? b.Substring(0, b.Length - 2) + "y" : e && !b.EndsWith("ee") ? cut : stem) + "ing");
            }
            foreach (string t in things.Split(' '))
            {
                string[] f = t.Split(':');
                Learn("nm", f[0], f.Length > 1 ? f[1] : Add(f[0]));
                if (f.Length > 1) Never(Add(f[0]), "?" + f[1]);                 // childs: children, or child's
            }
            foreach (string h in "is are,was were,has have,does do".Split(',')) Learn("ol", h.Split(' '));
            foreach (string pair in (misspelt + "," + hindiSpelling).Split(',')) { int i = pair.IndexOf(' '); spelling[pair.Substring(0, i)] = pair.Substring(i + 1); }
        }

        /// <summary>A form that is only made by mistake; not "seed" (see) and not "lied" (lie), which are words of their own.</summary>
        static void Never(string wrong, string right) { if (!Spelling.English.Lists(wrong)) spelling[wrong] = right; }

        /// <summary>go, goes; city, cities; book, books</summary>
        static string Add(string w) { return Ends(w, 'y') ? w.Substring(0, w.Length - 1) + "ies" : w + (Regex.IsMatch(w, "(s|sh|ch|x|z|[^aeiou]o)$") ? "es" : "s"); }

        static bool Ends(string w, char last) { return w[w.Length - 1] == last && "aeiou".IndexOf(w[w.Length - 2]) < 0; }

        static bool Is(string word, char kind) { return words.ContainsKey(word) && words[word].ContainsKey(kind); }

        // ---------- rules: what is wrong | what is right | why | not after these words in the same sentence ----------
        // A group with the name of a form must be such a word, and {b>s} turns it into the other form. A ? before the reason: other corrections are possible too.
        const string adverb = "((?:always|never|often|also|usually|sometimes|really|still|just|only|already|now) )?";
        const string start = "(?<=^|[,;:] |\\b(?:and|but|because|when|if|that|so|while|then|where|what|how|why|although|though) )";         // where a sentence begins
        const string alone = "(?<=^|[,;:] |\\b(?:but|because|when|if|that|while|although|though) )", inside = "(?<!\\b(?:get|gets|got|getting|be|been|is|are|am|was|were|come|comes|came|go|goes|went) )";      // no other name before it; not "come in" and "get in"
        const string after = "(?=[.,;:!?)]|$| (?:is|are|was|were|but|in|on|of|for|to|from|at|with|who|that|which|has|have|had|will|because|when|every|each|there|here|yesterday|today|tomorrow)\\b)";    // no other noun follows
        const string modal = "can|could|will|would|shall|should|may|might|must|can't|cannot|couldn't|won't|wouldn't|shouldn't", asks = modal + "|need that|do|does|did|don't|doesn't|didn't|what'd|how'd|where'd|why'd|let|lets|let's|make|makes|made|making|see|saw|help|helps|helped|watch|" +
            "hear|heard|suggest\\w*|recommend\\w*|insist\\w*|demand\\w*|require\\w*|request\\w*|propos\\w*|ask\\w*|important|essential|necessary|vital|crucial|better|rather|lest|order|orders|ordered|condition|wish|yesterday|last";
        const string number = "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty", unit = "second|minute|hour|day|week|month|year|decade", perfect = "have|has|had|having|haven't|hasn't|hadn't|\\w+'ve|\\w+'d";
        const string ago = "(?= (?:\\w+ ){0,4}(?:yesterday|last (?:night|week|month|year))[.!?]?$)", whose = "my|your|his|her|their|our", him = "me|him|her|us|them|you", past = "since (?:\\d|last|morning|childhood|yesterday|monday|january|birth|the)";
        const string relative = "father|mother|brother|sister|friend|teacher|son|daughter|wife|husband|uncle|aunt|boss|dog|cat|boy|girl|man|woman|child|student|doctor";

        static readonly Rule[] english = Table(
            // he goes, they go
            "(he|she) " + adverb + "(?!need (?:not|only|never)\\b)(?<b>\\w+) | $1 $2{b>s} | he, she, it ke saath verb me -s | " + asks,
            start + "it " + adverb + "(?!need (?:not|only|never)\\b)(?<b>\\w+) | it $1{b>s} | he, she, it ke saath verb me -s | " + asks,
            "(" + whose + "|the) (" + relative + ") (?<b>\\w+)(?= (?:to|in|at|on|the|a|an|me|him|them|us|" + whose + "|every|very|well|daily|not|with|for|early|hard|fast|home)\\b|[.,!?]|$) | $1 $2 {b>s} | ek vyakti ke saath verb me -s | and|or|nor|have|having|" + asks,
            "(he|she|it) don't | $1 doesn't | he, she, it ke saath 'doesn't' | ",
            "(he|she|it) do not | $1 does not | he, she, it ke saath 'does' | " + asks,
            "(he|she) (?:are|am) | $1 is | he, she, it ke saath 'is' | ",
            "(he|she) were | $1 was | he, she, it ke saath 'was' | if|wish\\w*|though|were|suppose\\w*|imagine|unless|whether|as|had|would|that",
            start + "it (?:are|am) | it is | he, she, it ke saath 'is' | ",
            "(we|they) (?:is|am) | $1 are | we, they ke saath 'are' | ",
            "(we|they) was | $1 were | we, they ke saath 'were' | ",
            "(we|they) " + adverb + "(?<s>\\w+) | $1 $2{s>b} | we, they ke saath verb me -s nahi lagta | ",
            "(I|you|we|they) doesn't | $1 don't | I, you, we, they ke saath 'don't' | ",
            start + "you (?:is|am) | you are | you ke saath 'are' | ",
            start + "you was | you were | you ke saath 'were' | ",
            start + "(you|I) " + adverb + "(?<s>\\w+) | $1 $2{s>b} | I, you ke saath verb me -s nahi lagta | ",
            alone + "I (?:is|are) | I am | I ke saath 'am' | ",
            "^(?<o>is|was|has|does) (you|we|they) | {o>l} $1 | you, we, they ke saath 'are', 'were', 'have', 'do' | ",
            "^are (he|she|it) | is $1 | he, she, it ke saath 'is' | ",
            "^do (he|she|it)(?=[^?]*\\?$) | does $1 | he, she, it ke saath 'does' | ",
            "(?<!\\b(?:of|for|in|on|to|with|by|from|like|about|at|behind|all|than|as|after|before) )this (are|were) | these $1 | ek se zyada ke liye 'these' | if|though|wish\\w*",
            "(?<!\\b(?:of|for|in|on|to|with|by|from|like|about|at|among|between|than) )(these|those) (?<o>is|was) | $1 {o>l} | these, those ke saath 'are', 'were' | ",
            "this (?<m>\\w+)(?= (?:are|were|have)\\b) | these ${m} | ek se zyada ke liye 'these' | ",
            "there (?<o>is|was) (many|several|two|three|four|five|six|seven|eight|ten)(?! \\w+ of) | there {o>l} $1 | ek se zyada ke saath 'are', 'were' | ",
            "there (?<l>are|were) (an?|one) (?!hundred|dozen)(?<n>\\w+)" + after + " | there {l>o} $1 ${n} | ek ke saath 'is', 'was' | ",
            "(?<=^|\\b(?:and|but|because|that|when) )((?:many|some|most|these|those|few|other|all|young|old|the|good|poor|rich) )?people (?<o>is|was|has) | $1people {o>l} | people bahuvachan hai | ",
            "(some|most|few|poor|rich|young|old|village) peoples | $1 people | people khud bahuvachan hai | ",
            "(?<=^|[,;] |\\b(?:and|but|because|that) )(everyone|everybody|someone|somebody|nobody|anyone|anybody|everything|nothing|something) (?<l>are|have) | $1 {l>o} | yeh shabd ekvachan hai | " + asks,
            "(each of (?:the|these|those|" + whose + ")|one of (?:the|these|those|" + whose + ")) (?<m>\\w+) (?<l>are|were|have) | $1 ${m} {l>o} | 'one of', 'each of' ke saath ekvachan | ",
            alone + "(the|these|those|all|some|many|most|" + whose + ") (?<m>\\w+) (?<o>is|was|has) | $1 ${m} {o>l} | ek se zyada ke saath 'are', 'were', 'have' | ",
            alone + "(the|an?|this|that|" + whose + ") (?!(?:family|team|class|group|club|company|party|nation) )(?<n>\\w+) (?<l>are|were|have) | $1 ${n} {l>o} | ek ke saath 'is', 'was', 'has' | and|or|nor|if|though|" + asks,
            "(?<!\\b(?:in|on|from) the )news (?<l>are|were|have) | news {l>o} | news ekvachan hai | ",
            "^(the )?police (?<o>is|was|has) | $1police {o>l} | police bahuvachan hai | ",
            "(" + whose + ") hairs (?:are|were) | $1 hair is | hair ekvachan hai | ",
            // did not go, can go, has gone, is going
            "(?<!\\b(?:the|a|" + whose + "|free|general|political|this|that|own|in|when|last|early|late|by|until|since) )(" + modal + ")( not)?( also| never| always)? (?-i:(?<p>[a-z]+)) | $1$2$3 {p>b} | can, will, should jaise shabd ke baad verb ka pehla roop | ",
            "(?<!^|\\b(?:the|a|" + whose + "|free|general|political|this|that|own|how|what|why|when|where|who|which) )(" + modal + ")( not)?( also| never| always)? (?!needs\\b)(?<s>\\w+) | $1$2$3 {s>b} | can, will, should jaise shabd ke baad verb ka pehla roop | ",
            "(I|you|he|she|it|we|they) (" + modal + ")( not)? (?<g>\\w+) | $1 $2$3 {g>b} | can, will, should jaise shabd ke baad verb ka pehla roop | ",
            "(I|you|he|she|it|we|they) (" + modal + ")( not)? to (?<b>\\w+) | $1 $2$3 ${b} | can, will, should jaise shabd ke baad 'to' nahi | what|all|whatever|everything|anything|much|best|as|way",
            "(would|could|should|must|might) of (?<q>\\w+) | $1 have ${q} | 'of' nahi, 'have' | ",
            "(can|could) able to | $1 | 'can' aur 'able to' saath nahi aate | ",
            "(will|would|should|may|might|must) able to | $1 be able to | 'be' chhoot gaya | ",
            "(did not|didn't|do not|don't|does not|doesn't) (?<p>\\w+) | $1 {p>b} | do, does, did ke baad verb ka pehla roop | ",
            "(did not|didn't|do not|don't|does not|doesn't) (?<s>\\w+) | $1 {s>b} | do, does, did ke baad verb ka pehla roop | ",
            "(?<=^|[,;] |\\b(?:what|where|when|why|how|who|which|and|but|so) )(did|does) (I|you|he|she|it|we|they) (?<p>\\w+) | $1 $2 {p>b} | do, does, did ke baad verb ka pehla roop | ",
            "(?<=^|[,;] |\\b(?:what|where|when|why|how|who|which|and|but|so) )(did|does) (he|she|it) (?<s>\\w+) | $1 $2 {s>b} | do, does, did ke baad verb ka pehla roop | ",
            "(have|has|had|having|I've|we've|you've|they've)( not| never| already| just| also| always| ever| recently| finally)? (?!did not|didn't)(?<p>\\w+) | $1$2 {p>q} | have, has, had ke baad verb ka teesra roop | ",
            "(have|has|had)( not| never| already| just| ever)? (?<b>go|eat|write|speak|buy|bring|learn|give|make|finish|receive|see|tell|say|send|lose|forget|choose|begin|grow|know|decide|arrive|submit) | $1$2 {b>q} | have, has, had ke baad verb ka teesra roop | ",
            "(I|he|she|we|they) (?<q>gone|seen|done|taken|given|written|eaten|spoken|known|begun|broken|chosen|forgotten) | $1 {q>p} | akele yeh verb ka doosra roop aata hai | " + perfect,
            "(I|we|they|you) been | $1 have been | 'been' se pehle 'have' | " + perfect,
            "(he|she|it) been | $1 has been | 'been' se pehle 'has' | " + perfect,
            "(want|wants|wanted|need|needs|needed|going|able|unable|try|tries|tried|trying|ready|happy|like|used|have|has|had|here|letter|how|not) to (?!had\\b)(?<p>\\w+) | $1 to {p>b} | 'to' ke baad verb ka pehla roop | ",
            "(want|wants|wanted|need|needs|needed|going|able|unable|try|tries|tried|trying|ready|happy|like|have|has|had) to (?<s>\\w+) | $1 to {s>b} | 'to' ke baad verb ka pehla roop | ",
            "(want|wants|wanted|need|needs|able|unable|try|tries|tried|trying|have|has|had) to (?<g>\\w+) | $1 to {g>b} | 'to' ke baad verb ka pehla roop | ",
            "I am (agree|belong|want|know|need|think|understand|believe|love|hope) | I $1 | is verb ke saath 'am' nahi lagta | ",
            "(he|she) is (?<b>agree|belong|want|know|need|think|understand|believe|love|hope) | $1 {b>s} | is verb ke saath 'is' nahi lagta | ",
            "(he|she|it) is (?<s>\\w+) | $1 ${s} | do verb saath nahi aate | ",
            "(I am|we are|they are|you are) (?<g>knowing|wanting|needing|believing|owning|belonging) | $1 {g>b} | yeh verb -ing me nahi aata | ",
            "(I am|he is|she is|we are|they are|you are|I was|he was|she was|we were|they were) (?<b>go|come|eat|write|speak|buy|bring|learn|do|give|take|make|play|work|study|live|read|sleep|sing|dance|watch|listen) | $1 {b>g} | am, is, are ke baad -ing wala roop | ",
            "(am|is|are|was|were) (went|came) | $2 | do verb saath nahi aate | ",
            "(is|are|was|were|be|been) (?<p>\\w+) by | $1 {p>q} by | is, was ke baad verb ka teesra roop | ",
            "(he|she|it) not (?<b>\\w+) | $1 does not ${b} | 'does' chhoot gaya | " + asks,
            "(I|we|they|you) not (?<b>\\w+) | $1 do not ${b} | 'do' chhoot gaya | " + asks,
            "(?<=^|\\b(?:because|but|that) )(he|she) (?<g>\\w+) | $1 is ${g} | 'is' chhoot gaya | is|was|of|with|about|see|saw|hear|heard|by|for",
            "I am having(?= (?:an?|one|two|three|many|no|some|\\d+) (?:\\w+ )?(?:brothers?|sisters?|sons?|daughters?|children|cars?|bikes?|house|phone|laptop|job|degree|doubts?|dog|cat|pen)\\b) | I have | apne paas hone ke liye 'have' | ",
            "(he|she) is having(?= (?:an?|one|two|three|many|no|some|\\d+) (?:\\w+ )?(?:brothers?|sisters?|sons?|daughters?|children|cars?|bikes?|house|phone|laptop|job|degree|doubts?|dog|cat|pen)\\b) | $1 has | apne paas hone ke liye 'has' | ",
            // time
            "(yesterday|last (?:night|week|month|year)),? (I|he|she|we|they|you) (?<b>go|come|eat|see|buy|meet|write|get|take|give|make|speak|tell|know|bring|play|work|watch|visit|call|ask) | $1 $2 {b>p} | beete samay ke liye past wala roop | ",
            "(I|you|we|they) have (?<q>\\w+)" + ago + " | $1 {q>p} | beete hue din ke saath 'have' nahi lagta | since|from|until",
            "(he|she|it) has (?<q>\\w+)" + ago + " | $1 {q>p} | beete hue din ke saath 'has' nahi lagta | since|from|until",
            "I am (?<g>\\w+)(?=(?: \\w+){0,5} " + past + ") | I have been ${g} | 'since' ke saath 'have been' | ",
            "(we|they|you) are (?<g>\\w+)(?=(?: \\w+){0,5} " + past + ") | $1 have been ${g} | 'since' ke saath 'have been' | ",
            "(he|she|it) is (?<g>\\w+)(?=(?: \\w+){0,5} " + past + ") | $1 has been ${g} | 'since' ke saath 'has been' | ",
            "since (?:the )?(?:last |past )?(\\d+|" + number + "|many|several|a|an) ((?:" + unit + ")s?)(?! ago| after| before) | for $1 $2 | samay ki lambai ke liye 'for' | ",
            inside + "(?:in|at) ((?:mon|tues|wednes|thurs|fri|satur|sun)day)(?!'| (?:morning|evening|night)) | on $1 | din ke saath 'on' | ",
            "(?:in|on) (\\d+(?::\\d\\d)?) ?(o'clock|am|pm) | at $1 $2 | baje ke saath 'at' | ",
            inside + "(?:in|on|at) ((?:last|next) (?:week|month|year))(?!'| of) | $1 | 'last', 'next' ke saath 'in', 'on' nahi | ",
            // the verb after a verb or a small word
            "(want|wants|wanted|hope|hopes|decided|planned|refused|promised) (?<b>go|eat|see|buy|become|learn|know|say|tell|give|get|do|bring|speak|sell|send|write|read|meet|marry|join|take|make) | $1 to ${b} | beech me 'to' chahiye | ",
            "(interested in|good at|fond of|capable of|tired of|afraid of|instead of|thank you for|thanks for|without|before|after) (?<b>go|eat|see|buy|become|learn|know|say|tell|give|do|bring|speak|sell|send|write|meet|take|make|come|choose|teach) | $1 {b>g} | in, of, for jaise shabd ke baad -ing wala roop | ",
            "(look|looks|looked|looking) forward to (?<b>meet|see|hear|work|visit|learn|receive|get|read|join|speak|talk|have|know) | $1 forward to {b>g} | 'look forward to' ke baad -ing wala roop | ",
            "(enjoy|enjoys|enjoyed|avoid|avoids|avoided|finish|finishes|finished) to (?<b>\\w+) | $1 {b>g} | is verb ke baad -ing wala roop | ",
            "(make|makes|made|let|lets) (me|him|her|us|them) to (?<b>\\w+) | $1 $2 ${b} | make, let ke baad 'to' nahi | ",
            "(discuss|discusses|discussed|discussing) about(?! (?:\\d|" + number + "|an? )) | $1 | 'discuss' ke baad 'about' nahi | ",
            "(return|returns|returned|returning|revert|reverted|reply|replied) back | $1 | 'back' ki zaroorat nahi | ",
            "(cope|copes|coped|coping) up with | $1 with | 'cope with' sahi hai | ",
            "married with(?! (?:\\d|" + number + "|no|(?:an? )?(?:kids?|child|children|sons?|daughters?|baby))\\b) | married to | 'married to' sahi hai | ",
            "(comprise|comprises) of | $1 | 'comprise' ke baad 'of' nahi | ",
            "despite of | despite | 'despite' ke baad 'of' nahi | ",
            "(?:he|she|we|they) (?:said|says)(?<=(\\w+ \\w+)) (me|us)(?= [a-z]) | $1 to $2 | 'said to me' ya 'told me' | ",
            "(I|he|she|we|they) told that (he|she|they|I|we|it|the|there) | $1 said that $2 | kisi ka naam na ho to 'said' | ",
            "(I|he|she|we|they|you) (told|tell|tells|asked|ask|asks) to (me|him|her|us|them) | $1 $2 $3 | tell, ask ke baad 'to' nahi | ",
            "(explain|explains|explained) (me|us|him|her|them)(?! (?:away|as|by)\\b) | $1 to $2 | 'explain to' sahi hai | ",
            "(suggest|suggested|suggests) me (an?|the|some|any) | $1 $2 | 'suggest' ke baad 'me' nahi | ",
            "(listen|listens|listened|listening) (music|songs|radio|me|him|her|us|them) | $1 to $2 | 'listen to' sahi hai | ",
            "(go|goes|going|went|gone|come|came|reach|reached) to home(?! (?:page|depot|base|screen|town|affairs|ministry|minister|improvement|loan)) | $1 home | 'home' ke pehle 'to' nahi | ",
            "(enter|entered|entering|enters) into ((?:the|" + whose + ") (?:room|house|class|classroom|building|hall|office|shop|village|city|garden|temple|school)) | $1 $2 | 'enter' ke baad 'into' nahi | ",
            "angry (?:on|upon) (" + him + ") | angry with $1 | 'angry with' sahi hai | ",
            "good in (maths|math|english|hindi|cricket|drawing|dancing|singing|cooking|computers) | good at $1 | 'good at' sahi hai | ",
            "(?:is|are|was) depends? (on|upon) | depends $1 | do verb saath nahi aate | ",
            // comparing
            "more (better|worse|easier|bigger|smaller|faster|slower|cheaper|stronger|taller|higher|richer|happier|older|younger|larger|longer|shorter|nicer|safer|simpler)(?= than|[.,;!?]|$) | $1 | '-er' ke saath 'more' nahi | ",
            "most (best|worst|easiest|biggest|smallest|fastest|cheapest|strongest|tallest|highest|richest|happiest|oldest|youngest|largest|longest|shortest|nicest|safest|simplest) | $1 | '-est' ke saath 'most' nahi | ",
            "more (tall|old|young|fast|slow|cheap|strong|rich|high|long|short|small|cold|hard|smart) than | $1er than | chhote shabd me 'more' nahi, '-er' | ",
            "(?<!greater |more |much )good than | better than | tulna ke liye 'better' | ",
            "bad than | worse than | tulna ke liye 'worse' | ",
            "elder than | older than | 'than' ke saath 'older' | ",
            "(senior|junior|superior|inferior) than | $1 to | 'senior to' sahi hai | ",
            "(better|more|less|worse|bigger|smaller|older|younger|faster|higher|lower|greater|taller|larger|rather|other|longer|easier|stronger|cheaper) then (he|she|it|the|a|an|me|him|her|them|us|you|" + whose + "|any|ever|that|this|before|\\d+|one|" + number + ") | $1 than $2 | tulna ke liye 'than' | if|when|once|until|first|get|gets|got|becomes?",
            "as same as | the same as | 'the same as' sahi hai | ",
            // one and many
            "(one of (?:the|" + whose + "|these|those) (?:(?:best|most \\w+|biggest|largest|oldest|greatest|richest|finest|famous|big|main|major|good|great|important) )?)(?<n>\\w+)" + after + " | $1{n>m} | 'one of' ke baad bahuvachan | ",
            "(?<!\\b(?:a|an|the|factor|class|grade|chapter|section|standard|std|level|unit|figure|fig|table|part|number|no|nos|article|page|room|version|step|day|phase|type|question|lesson|top|size|under|route|highway|jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|june?|july?|aug\\w*|sep\\w*|oct\\w*|nov\\w*|dec\\w*)\\.? ?|[\\d/.,:-] ?)(" + number + "|several|many|few|these|those|[2-9]|[1-9]\\d) (?!star\\b|point to\\b)(?<n>\\w+)" + after + " | $1 {n>m} | ek se zyada ke liye bahuvachan | ",
            "(?:^an?|(?-i:an?)) (?!people\\b)(?<m>\\w+)" + after + " | a {m>n} | 'a' ke saath ekvachan | ",
            "(each|every|another) (?<m>\\w+) | $1 {m>n} | each, every ke saath ekvachan | ",
            "(so |how |too |very )?much (people|friends|students|books|things|problems|questions|children|cars|houses|countries|cities|mistakes) | $1many $2 | ginti wali cheez ke saath 'many' | pretty",
            "(so |how |too |very )?many (money|information|water|homework|advice|knowledge|furniture|luggage|traffic|rice|milk|sugar|happiness) | $1much $2 | jise gina na ja sake uske saath 'much' | ",
            "less (people|students|books|children|cars|mistakes|problems|friends) | fewer $1 | ginti wali cheez ke saath 'fewer' | ",
            "amount of (people|students|books|children|cars|friends) | number of $1 | ginti wali cheez ke saath 'number of' | ",
            "an? (information|advice|furniture|luggage|homework|equipment|machinery|scenery|news)" + after + " | some $1 | ise gina nahi jata, 'a' nahi lagta | ",
            "(\\d+|" + number + ") (dozen|hundred|thousand|lakh|crore|million)s(?= (?!of\\b)[a-z]) | $1 $2 | ginti ke baad -s nahi | ",
            "(I|he|she) (am|is|was) (engineer|artist|actor|actress|author|editor|officer|architect|accountant|advocate|electrician|employee|orphan)" + after + " | $1 $2 an $3 | pesha batane me 'a' ya 'an' | ",
            "(I|he|she) (am|is|was) (doctor|teacher|student|lawyer|farmer|nurse|driver|soldier|businessman|businesswoman|politician|scientist|singer|writer|player|painter|carpenter|plumber|tailor|boy|girl|man|woman|housewife|manager|trader|shopkeeper|clerk|journalist|photographer|programmer|developer|designer|pilot|poet|professor)" + after + " | $1 $2 a $3 | pesha batane me 'a' ya 'an' | ",
            // a and an
            "(?:^a|(?-i:a))(?= (?-i:(?!eu|ew|uni(?!n|m)|unanim|us[aeiu]|ut[eio]|ub[ei]|ur[aeiou]|uk[aeur]|ug[ae]|one\\b|once\\b|ouija|(?:am|an|and|are|as|at|if|in|is|it|of|on|or|us|un|al|et|el|en)\\b)[aeiou][a-z]+|(?!Eu|Ew|One|Once|Ouija|(?:Am|An|And|Are|As|At|If|In|Is|It|Of|On|Or)\\b)[AEIO][a-z]{2,}|hour|honest|honou?r|heir)) | an | a, e, i, o, u ki awaaz se pehle 'an' | ",
            "(?:^a|(?-i:a))(?= (?-i:MBA|MLA|MP|MNC|FIR|SMS|NGO|LLB|MRI|NRI|HR|SDM|SHO|SP|RTI|LPG|SUV|LED|LCD|ATM|EMI|IIT|IAS|IPS|X-ray|x-ray)\\b) | an | is awaaz se pehle 'an' | ",
            "an(?= (?-i:(?!(?:led|rti|nri|mri|ngo|fir|mla|mba|nda|sos|roi)\\b)(?:uni(?!n|m)|us[aeu]|eu|one\\b|once\\b|uti|year|you|yel|hou(?!r)|hand|hundred|half|happ|hard|high|hug|hot\\b|hom|hors|head|help|[bcdfgjklmnpqrstvwz](?=[a-z]*[aeiou])[a-z]{2})[a-z]*)\\b(?!-)) | a | is awaaz se pehle 'a' | ",
            // questions
            "^(why|where|how|what|when) (you|he|she|they|we|I) (are|is|am|was|were|will|can|should|have|has)(?=[^,;:]*\\?$)(?![^?]*\\b(?:is|are|was|were|do|does|did|will|can)\\b) | $1 $3 $2 | sawal me pehle is, are, will | ",
            "^(why|where|how|what|when) (you|he|she|they|we|I) (?<p>\\w+)(?=[^,;:]*\\?$)(?![^?]*\\b(?:is|are|was|were|do|does|did|will|can)\\b) | $1 did $2 {p>b} | sawal me 'did' | ",
            "^(why|where|how|what|when) (you|they|we|I) (?<b>\\w+)(?=[^,;:]*\\?$)(?![^?]*\\b(?:is|are|was|were|do|does|did|will|can)\\b) | $1 do $2 ${b} | sawal me 'do' | ",
            "^(why|where|how|what|when) (he|she|it) (?<s>\\w+)(?=[^,;:]*\\?$)(?![^?]*\\b(?:is|are|was|were|do|does|did|will|can)\\b) | $1 does $2 {s>b} | sawal me 'does' | ",
            // words that sound alike
            "it's own | its own | apnepan ke liye 'its' | ",
            "its (a|an|the|been|because|not(?! (?:in|un|im)\\w+))(?![-\\w]) | it's $1 | 'it is' ka chhota roop 'it's' | ",
            "you're own | your own | apnepan ke liye 'your' | ",
            "your (an?|the|not|very welcome|going to)(?![-.\\w]) | you're $1 | 'you are' ka chhota roop 'you're' | ",
            "their (is|are|was|were|has been|have been|will be) | there $1 | 'hai' ke liye 'there' | ",
            "there own | their own | apnepan ke liye 'their' | ",
            "(?:don't|didn't|doesn't|do not|did not|does not)(?<=(\\S+(?: not)?)) no(?= (?:what|how|why|where|who|that|when|about|the|if)\\b|[.,!?]|$) | $1 know | 'jaanna' ke liye 'know' | ",
            "(to|can|cannot|could) here (from|you|me|the|it|him|her) | $1 hear $2 | sunne ke liye 'hear' | ",
            "(come|sit|stay|wait|live) hear(?=[.,!?]|$) | $1 here | 'yahan' ke liye 'here' | ",
            "(to|will|would|can|could|might|may|don't|not|never|didn't) loose ((?:(?:" + whose + "|the) )?(?:weight|hope|money|time|control|interest|patience|focus|heart|faith|confidence|job|match|game|way|temper|chance)) | $1 lose $2 | khone ke liye 'lose' | ",
            "(an|any|no|side|positive|negative|bad|harmful|adverse|good|great|major|big) affect(s)?(?= on| of|[.,;]|$) | $1 effect$2 | asar (naam) ke liye 'effect' | ",
            "(an|some|any|good|bad|legal|medical|" + whose + ") advise(?= [a-z]|[.,;!?]|$) | $1 advice | salah (naam) ke liye 'advice' | ",
            "(to|would|will|can|could|should|please|I|we) advice (" + him + "|people|that) | $1 advise $2 | salah dene ke liye 'advise' | ",
            "(to|will|can|cannot|please|kindly) except (" + whose + "|the|this|it|me|him) | $1 accept $2 | maanne ke liye 'accept' | ",
            "(everyone|everybody|nobody|nothing|everything|no one) accept (" + him + "|for|one) | $1 except $2 | 'chhodkar' ke liye 'except' | ",
            "(is|are|was|were|am) quiet (big|small|large|long|high|low|old|new|hot|cold|strong|fast|bad|hard|important|useful|famous|popular|rich|poor|tired|busy|happy|sad|good|nice|well|difficult|easy|expensive|sure|clear|interesting|similar|different|right|common) | $1 quite $2 | 'kaafi' ke liye 'quite' | ",
            "(is|are|was|were|am) to (much|many|late|early|big|small|expensive|difficult|hot|tired|busy|old|young|heavy) | $1 too $2 | 'zyada' ke liye 'too' | ",
            "who's (name|father|mother|son|daughter|car|house|book|brother|sister|wife|husband|parents) | whose $1 | 'kiska' ke liye 'whose' | ",
            "weather or not | whether or not | 'ya nahi' ke liye 'whether' | ",
            "(know|ask|asked|decide|check|wonder|wondering|sure) weather (the|he|she|it|they|we|you|I|to) | $1 whether $2 | 'ya nahi' ke liye 'whether' | ",
            "^were (are|is|do|did|does|can|will) | where $1 | 'kahan' ke liye 'where' | ",
            "(has|have|had) lead to | $1 led to | lead ka teesra roop 'led' | ",
            "(to|can|can't|cannot|could|couldn't) breath | $1 breathe | saans lene ke liye 'breathe' | ",
            "(respected|dear|vice) principle | $1 principal | school ke mukhiya ke liye 'principal' | ",
            "the principle(?= of (?:the|this|that|" + whose + ") (?:school|college|institute)) | the principal | school ke mukhiya ke liye 'principal' | ",
            "stationary (shop|items|goods|material) | stationery $1 | kaagaz-kalam ke liye 'stationery' | ",
            "(wear|wears|wearing|wore|wash|washing|washed|new|warm|woollen|" + whose + ") cloths | $1 clothes | kapdon ke liye 'clothes' | ",
            // joined and separate words, and the rest
            "(?<=^|[,;] )therefor | therefore | spelling | ",
            "wont(?! to) | won't | spelling | ",
            "may be(?=(?: (?:he|she|it|they|we|I|you|the|this|that|there)\\b))(?<=^may be) | maybe | 'shayad' ke liye 'maybe' | ",
            "everyday(?=[.,!?]|$| (?:I|he|she|we|they|you|in|at|for|to|before|after)\\b) | every day | 'roz' ke liye 'every day' | ",
            "now[- ]a[- ]days | nowadays | ek hi shabd | ",
            "(my|your|him|her|it|our|them) (self|selves)(?!-| (?:respect|esteem|confidence|worth|control|image|interest|introduction|study|defence|defense|employed)) | $1$2 | ek hi shabd | ",
            "(?<=^|, )lets(?= (?:go|see|start|begin|do|make|play|talk|take|meet|try|have|discuss|learn|look|get|eat|dance|work)\\b) | let's | 'let us' ka chhota roop 'let's' | ",
            "(?<=^|, )off course | of course | 'of course' sahi hai | ",
            "no any | no | dono saath nahi aate | ",
            "according to me | in my opinion | apni raay ke liye | ",
            "^myself(?-i:(?= [A-Z][a-z])) | I am | apna parichay 'I am' se | ",
            "(?-i:u)(?= (?:are|can|have|will|know|want|should|need|do|did|were|must|may|get|to|and|for|in|so|all|very)\\b) | you | poora shabd | ",
            "(?-i:ur)(?= [a-z]) | your | poora shabd | ",
            "(a|an|the|of|to|and|for|with|at|by|from|as|he|she|they|we|I|this|be|or|if|but|not|" + whose + "|its) \\1(?![-']) | $1 | shabd do baar hai | ",
            "(?-i:i)(?= (?!=|in\\b|to n\\b)[a-z]|'(?:m|ve|ll|d)\\b) | I | 'I' hamesha bada | ");

        static readonly Rule[] hindi = Table(
            "(मैं (?:(?!कि |वह |यह |वे |जो |कोई |तो |और |ने |को |से |में |का |की |के |पर |तक |आप |तुम |हम )[^ ,।?!]+ ){0,6}?(?:(?!लगत|होत|पड़त|मिलत)[^ ,।?!]+त[ाी]|रहा|रही|गया|गई|गयी|चुका|चुकी|आया|आई)) हैं? | $1 हूँ | 'मैं' ke saath 'हूँ' | ",
            "(तुम (?:[^ ,।?!]+ ){0,6}?(?:[^ ,।?!]+ते|रहे|रही|गए|गये|चुके)) हैं? | $1 हो | 'तुम' ke saath 'हो' | ",
            "([^ ,।?!]*[^ ,।?!स]ते|रहे|गए|गये|चुके|आए|आये) है | $1 हैं | bahuvachan ya aadar ke saath 'हैं' | ",
            "((?:कर|हो|जा|आ|रह|सक|दे|ले|खा|पी|कह|बोल|चल|पढ़|लिख|देख|सुन|मिल|लग|बन|चाह|जान|मान|समझ|सोच|खेल|सो|बैठ|उठ|रख|निकल|दिख|पड़|बता|बना|चला|पा|मार|दौड़|हँस|रो|सीख|बेच|खरीद)ता|रहा|गया|चुका|किया|दिया|लिया|आया|हुआ|कहा|बताया|पाया) हैं | $1 है | ekvachan ke saath 'है' | ",
            "((?:^|[,।] ?)(?:हम|वे|ये) (?!को|ने|से|में|का|की|के|पर|तो|दोनों में)(?:(?!कि |जो |और |वह |यह |कोई |एक |जिस|कुछ )[^ ,।?!]+ ){0,5})है(?=[ ]?[।?!.]|$) | $1हैं | 'हम', 'वे', 'ये' ke saath 'हैं' | ",
            "(है|हैं|हूँ|हूं|था|थी|थे|होगा|कहा|बताया|चाहिए|लगता है|सोचा|पूछा) की(?= (?:वह|यह|वे|ये|मैं|हम|तुम|आप|कोई|कुछ|क्या|कब|कहाँ|कहां|कैसे|कौन|अगर|जब|इस|उस|इन|उन|अब|भारत|सभी|सब|मुझे|हमें|उसे|उन्हें|उसका|उसकी|उसके|उनका|उनकी|उनके|इसका|मेरा|मेरी|मेरे|हमारा|हमारी)(?![\\p{L}\\p{M}])) | $1 कि | do vaakya jodne ke liye 'कि' | ",
            "([^ ,।?!]+ों) कि(?= [^ ,।?!]+(?: [^ ,।?!]+)?) | $1 की | sambandh ke liye 'की' | ",
            "(उस|इस|जिस|किस|उन|इन|जिन) कि | $1की | sambandh ke liye 'की' | ",
            "मेरे को | मुझे | 'मुझे' sahi hai | ",
            "तेरे को | तुझे | 'तुझे' sahi hai | ",
            "मैं (को|से) | मुझ$1 | 'मैं' ka roop badalta hai | ",
            "वह (ने|को|से|का|की|के|में|पर) | उस$1 | 'वह' ka roop badalta hai | ",
            "यह (ने|को|से|का|की|के|में|पर) | इस$1 | 'यह' ka roop badalta hai | ",
            "वे ने | उन्होंने | 'वे' ka roop badalta hai | ",
            "कोई (ने|को|से|का|की|के|में|पर) | किसी $1 | 'कोई' ka roop badalta hai | ",
            "कौन (ने|को|का|की|के) | किस$1 | 'कौन' ka roop badalta hai | ",
            "यह लोग | ये लोग | bahuvachan ke saath 'ये' | ",
            "वह लोग | वे लोग | bahuvachan ke saath 'वे' | ",
            "^मैं ((?:(?!ने |नहीं )[^ ,।?!]+ ){0,3}(?:किया|दिया|लिया|कहा|देखा|खाया|लिखा|सुना|बताया|पूछा|सोचा|खरीदा|बनाया)(?: है| था)?)(?=[ ]?[।?!.,]|$) | मैंने $1 | is kaam ke saath 'मैंने' | ",
            "((?:^|[,।] ?)(?:(?:मेरी|उसकी|हमारी|तुम्हारी|आपकी|एक|वह|यह) )?(?:लड़की|माँ|मां|बहन|बेटी|पत्नी|दादी|नानी|महिला|औरत|रानी|गाय) (?!को|ने|से|में|का|की|के|पर|और|तथा|या)(?:(?!ने |को |का |के |की |कि |जो |और )[^ ,।?!]+ ){0,3}?(?:कर|हो|जा|आ|रह|सक|दे|ले|खा|पी|कह|बोल|चल|पढ़|लिख|देख|सुन|बना|चाह|जान|मान|समझ|सोच|खेल|सो|बैठ)त)ा (है|था) | $1ी $2 | stree ke saath stree wala roop | ",
            "(में|का|की|के|को|ने|है|हैं|था|थी|थे|और|यह|वह|कि|पर|से) \\1 | $1 | shabd do baar hai | ",
            "([^ ]*)ध्द([^ ]*) | $1द्ध$2 | sahi akshar 'द्ध' | ",
            "([^ ]*[ािुूो])ऐ([ंँ]?) | $1ए$2 | sahi akshar 'ए' | ",
            "([^ ]*ा)ईय(ों|ाँ|ां) | $1इय$2 | bahuvachan me chhoti 'इ' | ");

        static readonly Rule[] hinglish = Table(
            "((?:^|[,.] )(?:main|mai) (?:(?!ki |wo |woh |yeh |ye |jo |koi |toh |to |aur |ne |ko |se |me |mein |ka |ke |par |aap |tum |hum )[^ ,.?!]+ ){0,6}?(?:(?!lagt|hot|padt|milt)[a-z]+t[ai]|raha|rahi|gaya|gayi|gai|chuka|chuki|aaya|aayi)) hain? | $1 hoon | 'main' ke saath 'hoon' | ",
            "(tum (?:[^ ,.?!]+ ){0,6}?(?:[a-z]+te|rahe|rahi|gaye|chuke)) hain? | $1 ho | 'tum' ke saath 'ho' | ",
            "((?:kar|ho|ja|jaa|aa|a|reh|rah|sak|de|le|kha|khaa|pee|keh|kah|bol|chal|padh|likh|dekh|sun|mil|lag|ban|chah|chaah|jaan|jan|maan|man|samajh|soch|khel|so|baith|uth|rakh|nikal|dikh|pad|bata|bana|chala|paa|pa|maar|mar|daud|seekh|bech|khareed|poochh|pooch|puch)te|rahe|gaye|chuke|aaye) hai | $1 hain | bahuvachan ya aadar ke saath 'hain' | ",
            "((?:kar|ho|ja|jaa|aa|a|reh|rah|sak|de|le|kha|khaa|keh|kah|bol|chal|padh|likh|dekh|sun|mil|lag|ban|chah|chaah|jaan|jan|maan|man|samajh|soch|khel|so|baith|uth|rakh|nikal|dikh|pad|bata|bana|chala|paa)ta|raha|gaya|chuka|kiya|diya|liya|aaya|hua) hain | $1 hai | ekvachan ke saath 'hai' | ",
            "((?:^|[,.] )(?:hum|wo log|woh log|ye log|yeh log) (?!ko|ne|se|me|mein|ka|ki|ke|par|to|toh)(?:(?!ki |jo |aur |wo |woh |yeh |ye |koi |ek |kuch |kuchh )[^ ,.?!]+ ){0,5})hai(?=[?!.]|$) | $1hain | 'hum', 'wo log' ke saath 'hain' | ",
            "mere ko | mujhe | 'mujhe' sahi hai | ",
            "tere ko | tujhe | 'tujhe' sahi hai | ",
            "(?:woh|wo) (ne|ko|se|ka|ki|ke) | us$1 | 'woh' ka roop badalta hai | ",
            "^(?:main|mai) ((?:(?!ne |nahi |nahin )[^ ,.?!]+ ){0,3}(?:kiya|diya|liya|kaha|dekha|khaya|likha|suna|bataya|poochha|poocha|pucha|socha|kharida|banaya)(?: hai| tha)?)(?=[?!.,]|$) | maine $1 | is kaam ke saath 'maine' | ",
            "((?:^|[,.] )(?:(?:meri|uski|hamari|tumhari|aapki|ek|woh|wo|yeh|ye) )?(?:ladki|maa|behen|bahan|behan|beti|patni|biwi|didi|mummy|dadi|nani|mahila|aurat|gaay) (?!ko|ne|se|me|mein|ka|ki|ke|par|aur|ya)(?:(?!ne |ko |ka |ke |ki |jo |aur )[^ ,.?!]+ ){0,3}?(?:(?:kar|ho|ja|jaa|aa|reh|rah|sak|de|le|kha|pee|keh|kah|bol|chal|padh|likh|dekh|sun|bana|chah|jaan|maan|samajh|soch|khel|so|baith)t|rah))a (hai|tha) | $1i $2 | stree ke saath stree wala roop | ",
            "(ka|ke|ko|ne|hai|hain|tha|thi|aur|mein|me|yeh|woh|ki|par) \\1 | $1 | shabd do baar hai | ");

        /// <summary>One line of a table.</summary>
        sealed class Rule
        {
            public Regex Find, Not;
            public string Fix, Why;
            public bool Sure, Case;                                             // Case: capital letters count, so it is no use in a sentence written in capitals only
        }

        static Rule[] Table(params string[] lines)
        {
            if (forms.Count == 0) Learn();
            Rule[] all = new Rule[lines.Length];
            for (int i = 0; i < all.Length; i++)
            {
                string[] p = lines[i].Split(new string[] { " | " }, StringSplitOptions.None);
                all[i] = new Rule();
                all[i].Find = Words(p[0]); all[i].Fix = p[1]; all[i].Why = p[2].TrimStart('?', ' ');
                if (p[3] != "") all[i].Not = Words(p[3]);
                all[i].Sure = p[2][0] != '?'; all[i].Case = p[0].IndexOf("(?-i:") >= 0;
            }
            return all;
        }

        /// <summary>Whole words only. The usual \b does not know the vowel signs of Hindi.</summary>
        static Regex Words(string find)
        {
            find = find.Replace("'", "['’]").Replace("ड़", "(?:\u095C|ड़)").Replace("ढ़", "(?:\u095D|ढ़)");               // these two can be one character or two
            return new Regex("(?<![" + letters + "\\p{N}_'’-])(?:" + find + ")(?![" + letters + "\\p{N}_])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        }

        // ---------- checking ----------
        const string letters = @"\p{L}\p{M}\u200C\u200D";
        static readonly Regex masks = new Regex(@"https?://\S+|www\.\S+|\S+@\S+\.\w+|[A-Za-z]:\\\S*|\S*\w\.(?:com|in|org|net|exe|docx?|xlsx?|pdf|js|py|cs|html?|zip|txt|jpe?g|png)\b\S*|\S*[_\\=#{}<>]\S*", RegexOptions.IgnoreCase),
            ends = new Regex(@"[.!?।॥]+[""'”’)\]]*(?=\s|$)|\n+"), word = new Regex("(?<![" + letters + @"\p{N}_'’-])[" + letters + "]+(?:['’][" + letters + "]+)?(?![-" + letters + "])"),
            abbreviation = new Regex(@"(?:^|[\s(""“'‘])(?:[A-Za-z]|e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|no|nos|rs|approx|fig|vol|pp|cf|al|inc|ltd|co|jr|sr|prof|govt|dept|est|min|max|avg|sec|hrs?|kms?|gms?|ex|eg|ie|viz|a\.m|p\.m|u\.s|u\.k|b\.a|m\.a|ph\.d|smt|shri|kr|dt|ref|sub|tel|mob|ph|add|jan|feb|mar|apr|aug|sept?|oct|nov|dec|डॉ|श्री|श्रीमती|कु|रु|सं|क्र|प्रो|पं|मो|[\u0900-\u097F]{1,2})$", RegexOptions.IgnoreCase);
        // The words that tell the language of a sentence. Me, to, do, is and the are words of both.
        static readonly Dictionary<string, bool> inEnglish = Set("the of and is are was were with that this it for have has had not from by an be as at they you he she we his her their my your which who what when where will can would could should there been does did but " +
                "or if because about into than then very also i i'm don't it's its our us me do to in on a"),
            inHinglish = Set("hai hain ho hoon hun hoo hu tha thi ka ki ke ko ne se mein aur ya bhi toh jo ji haan nahi nahin nahee nhi kya kyu kyun kyon kyunki kyonki kyuki kyunke yeh ye woh wo wahi yahi yahin wahin raha rahi rahe rha " +
                "rhi rhe hota hoti hote hona hone hua hui huye hoga hogi honge hokar kar karo karna karne karni karta karti karte kare karein karega karegi karenge karunga karungi karke kiya kiye kijiye gaya gayi gaye gya " +
                "gyi jana jaana jane jaane jata jati jate jaata jaati jaate jao jaao jaye jaaye jayega jayegi jayenge jakar aaya aayi aaye aata aati aate aao aana aane aakar aayega aayegi aayenge diya diye dena dene deta " +
                "deti dete dein dega degi denge dunga dijiye dekar liya liye lena lene leta leti lete lein lega lenge lunga lijiye lekar chahiye chahie chahta chahti chahte chahe sakta sakti sakte sakega mera meri mere " +
                "mujhe mujhko maine tera teri tere tum tumhe tumko tumhara tumhari tumhare tumne tune hum hume hamein humein humko humne hamne hamara hamari hamare humara humari humare aap aapka aapki aapke aapko aapne " +
                "aapse apna apni apne uska uski uske usko usne usse usme unka unki unke unko unhe unhone iska iski iske isko isne isse isme inka inki inke inko inhe inhone jis jisme jisko jiska jiski jiske jisne kis kisi " +
                "kisko kiska kiski kiske kisne kaun kaunsa kaunse koi kuch kuchh sab sabhi sabse sabko sabka kitna kitni kitne itna itni itne jitna jitni jitne jaisa jaisi jaise aisa aisi aise waisa waise kaisa kaisi kaise " +
                "jahan kahan wahan yahan kahin kab kabhi abhi idhar udhar andar bahar upar neeche peeche aage saamne samne paas taraf tarah jagah tak agar lekin magar parantu phir isliye taaki jabki matlab yaani tatha evam " +
                "athva warna sirf bina khud bahut bohot zyada jyada thoda thodi thode sahi galat theek thik alag saaf barabar dobara wapas hamesha poora poori poore saara saari saare naya nayi naye purana purani purane " +
                "bada badi bade chhota chhoti chhote chota choti chote accha acchi acche acha achi achha achhi achhe achcha lamba dono teeno ek teen paanch pehla pehli pehle pahle doosra doosri doosre dusra dusri dusre " +
                "baar baad saath sath aaj kal roz subah shaam raat saal samay waqt ghar log logon desh dost bhai behen beta beti bachche bachcha ladka ladki ladke aadmi aurat kaam baat baatein naam sawal jawab shabd jeevan " +
                "paani khana wala wali wale zaroor zaroori jaruri shayad bilkul jaldi kripya namaste dhanyavaad dhanyawad shukriya kaha kahi kehna kehte bola bolo bolna dekho dekha dekhna dekhta likho likha likhna padho " +
                "padha padhna suno khaya chalo chala chali chale chalna chalta chalti chalte rakho rakha rakhna laga lagi lage lagta lagti lagao bana bani banta banti banaya banayi banaye banao khola kholo khula khuli " +
                "khule mila mili milta milti milega samajh pata bas");
        static readonly Regex verbal = new Regex("^[a-z]+(?:[eao]in|[eo]nge|o?unga|oonga|o?ungi|oongi|[eao]ga|[eao]gi|[oa]ge|ogi|iye|iyega|iyan|iyon|aata|aati|aate|aaya|aayi|aaye|aana|aane|kar|karke|wala|wali|wale)$"),        // dekhein, likhenge, dabakar: forms of Hindi words in English letters
            others = Words("आहे|आहेत|नाही|आणि|मी|झाले|केले|छ|छन्|हुन्छ|अस्ति|इति"), devanagari = new Regex("[\u0904-\u0939]");                                                // others: Marathi, Nepali and Sanskrit use the same letters

        // what is wrong in every language
        static readonly Regex gap = new Regex(@"(?<=[\p{L}\p{M}\p{N})]) +(?=[,;!?](?:\s|$)|\.(?:\s|$))"), close = new Regex(@"(?<=[\p{Ll}\p{Lo}\p{M}]{2})[,;](?=[\p{Ll}\p{Lo}]{2})|(?<=[\p{L}\p{M}])।(?=\p{L})|(?<=\b[a-z]{3,}|\b[A-Z][a-z]{2,} [a-z]{1,2})[.?!](?=[A-Z][a-z]+\b(?![.(]))"),
            wide = new Regex(@"(?<=[\p{L}\p{M},]) {2,3}(?=\p{L})"), twice = new Regex(@"(?<=[\p{L}\p{M}])(?:,,|\.\.)(?=\s|$)"), small = new Regex(@"(?<=^|(?<=[a-z]{3})[.!?] )(?:[ai]|[a-z][a-z']+)(?=[ ,])");

        public static bool Letter(char c) { return char.IsLetterOrDigit(c) || c == '\'' || c == '’' || c == '\u200C' || c == '\u200D' || c >= '\u0900' && c < '\u0964'; }

        /// <summary>The mistakes in one paragraph, in their order.</summary>
        public static List<Slip> Check(string paragraph)
        {
            List<Slip> found = new List<Slip>();
            if (paragraph.TrimStart().StartsWith("/")) return found;            // a question for the AI
            string text = masks.Replace(paragraph.Replace('\v', '\n').Replace('\u00A0', ' '), delegate(Match m) { return new string('\u0001', m.Length); });
            char usual = Language(text, '-');
            for (int from = 0; from < text.Length; )
            {
                int to = text.Length;
                for (Match m = ends.Match(text, from); m.Success; m = m.NextMatch())
                    if (m.Value[0] != '.' || !Short(text, m.Index)) { to = m.Index + m.Length; break; }
                Sentence(paragraph, text.Substring(from, to - from), from, usual, found);
                for (from = to; from < text.Length && char.IsWhiteSpace(text[from]); ) from++;
            }
            Marks(paragraph, text, usual, found);
            found.Sort(delegate(Slip a, Slip b) { return a.At != b.At ? a.At - b.At : b.Old.Length - a.Old.Length; });
            for (int i = 1; i < found.Count; ) if (found[i].At < found[i - 1].End) { found[i - 1] = found[i - 1].And(found[i]); found.RemoveAt(i); } else i++;
            return found;
        }

        static Dictionary<string, bool> Set(string words) { Dictionary<string, bool> d = new Dictionary<string, bool>(); foreach (string w in words.Split(' ')) d[w] = true; return d; }

        /// <summary>Is there a short form before this place, such as Dr or etc? Then a full stop there does not end the sentence.</summary>
        static bool Short(string text, int end) { int from = Math.Max(0, end - 12); return abbreviation.IsMatch(text.Substring(from, end - from)); }

        /// <summary>e English, d Hindi in its own letters, h Hinglish; the given one when the words do not tell.</summary>
        static char Language(string s, char otherwise)
        {
            int own = devanagari.Matches(s).Count, latin = 0, e = 0, h = 0, both = 0;
            foreach (char c in s) if (c >= 'A' && c <= 'z') latin++;
            if (own > 0 && own * 2 >= latin) return others.IsMatch(s) ? '-' : 'd';
            MatchCollection each = word.Matches(s);
            foreach (Match m in each)
            {
                string w = m.Value.ToLowerInvariant().Replace('’', '\'');
                if (inEnglish.ContainsKey(w)) e++;
                else if (inHinglish.ContainsKey(w)) { if (Spelling.English.Usual(m.Value)) both++; else h++; }
                else if (verbal.IsMatch(m.Value) && !Spelling.English.Knows(w, true)) h++;
            }
            if (h == 0 && both > 0) foreach (Match m in each) if (!Spelling.English.Knows(m.Value, true) && !spelling.ContainsKey(m.Value.ToLowerInvariant())) { h = both; both = 0; break; }           // log, Jane, beta: English as well, as long as every other word is
            if (h > 0 && (h + both) * 2 >= e) return 'h';
            if (e > (otherwise == 'h' ? 2 : 0)) return 'e';
            if (latin == 0 || otherwise != '-') return otherwise;
            int all = 0, known = 0;                                             // a heading, a name: only the dictionary can tell
            foreach (Match m in each) if (m.Length > 2) { all++; if (Spelling.English.Usual(m.Value)) known++; }
            return known > 0 && known * 3 >= all * 2 ? 'e' : '-';
        }

        static void Sentence(string paragraph, string s, int from, char usual, List<Slip> found)
        {
            bool capitals = s.Length > 3 && s == s.ToUpperInvariant() && s != s.ToLowerInvariant();
            if (capitals) s = s.ToLowerInvariant();
            char language = Language(s, usual);
            foreach (Rule r in language == 'e' ? english : language == 'd' ? hindi : language == 'h' ? hinglish : new Rule[0])
                for (Match m = r.Find.Match(s); m.Success; m = m.NextMatch())
                {
                    if (r.Case && capitals || m.Value.IndexOf('\u0001') >= 0 || r.Not != null && r.Not.IsMatch(s.Substring(0, m.Index))) continue;
                    Note(paragraph, from + m.Index, m.Length, Right(r, m), r.Why, r.Sure, capitals, found);
                }
            if (language != '-') foreach (Match m in word.Matches(s)) Spell(paragraph, s, from, m, language, capitals, found);
        }

        static readonly Regex oblique = new Regex(@"\G (?:को|का|के|की|से|ने|में|पर|तक)(?![\p{L}\p{M}])");

        /// <summary>One word: first the list of well-known mistakes, then the dictionary.</summary>
        static void Spell(string paragraph, string s, int from, Match m, char language, bool capitals, List<Slip> found)
        {
            string w = m.Value, right;
            int end = m.Index + m.Length;
            if (end < s.Length && char.IsDigit(s[end])) return;                 // A4, 5th
            bool name = !capitals && char.IsUpper(w[0]) && s.Substring(0, m.Index).Trim(' ', '"', '“', '‘', '\'', '(', '[', '*', '•') != "";                     // a capital letter inside a sentence
            if (spelling.TryGetValue(w.ToLowerInvariant().Replace('’', '\'').Replace("\u200C", "").Replace("\u200D", "").Replace("\u095C", "ड़").Replace("\u095D", "ढ़"), out right))
            {
                if (language != 'h' || w.Length > 4) Note(paragraph, from + m.Index, m.Length, right.TrimStart('?'), "spelling", !name && right[0] != '?', capitals, found);
                return;
            }
            if (w.EndsWith("'s") || w.EndsWith("’s")) w = w.Substring(0, w.Length - 2);          // Ravi's
            if (language == 'h' && (w.Length < 6 || w[0] > 127 || Spelling.Hindi.Sounds(w))) return;          // an English word among Hindi ones in English letters
            if (w.Length < (language == 'd' ? 3 : 4) || (w[0] < 128) == (language == 'd') || !capitals && w.Substring(1) != w.Substring(1).ToLowerInvariant()) return;                   // NASA, iPhone
            if (w.EndsWith("in") && end < s.Length && "'’".IndexOf(s[end]) >= 0) return;                                                                             // goin'
            Spelling list = language == 'd' ? Spelling.Hindi : Spelling.English;
            if (language == 'd' && w.EndsWith("ो") && oblique.IsMatch(s, end) && list.Common(w + "ं") > list.Common(w)) { Note(paragraph, from + m.Index, w.Length, w + "ं", "'" + oblique.Match(s, end).Value.Trim() + "' se pehle 'ों'", true, false, found); return; }      // लोगो को
            if (list.Knows(w, capitals)) return;
            Spelling.Guess g = list.Meant(w);
            if (g == null || language == 'h' && !g.Sure || g.Word.IndexOf(' ') > 0 && char.IsUpper(w[0]) && !capitals || name && g.Far > (w.Length < 7 ? 14 : 27)) return;   // most unknown words with a capital letter are names
            Note(paragraph, from + m.Index, w.Length, g.Word, string.Equals(w, g.Word, StringComparison.OrdinalIgnoreCase) ? "naam bade akshar se" : "spelling", g.Sure && !name && language != 'h' && !(char.IsUpper(w[0]) && !capitals && g.Far > 26), capitals, found);
        }

        /// <summary>What the found words should be; null when one of them is not the kind of word that the rule is about.</summary>
        static string Right(Rule r, Match m)
        {
            foreach (char k in "bspqgnmol")
            {
                Group g = m.Groups[k.ToString()];
                string w = g.Value.ToLowerInvariant();
                if (g.Success && (!Is(w, k) || k == 'b' && Is(w, 'p') || k == 'p' && Is(w, 'b'))) return null;         // he put, he read: the past, and right
            }
            return Regex.Replace(m.Result(r.Fix), @"\{(\w)>(\w)\}", delegate(Match t) { char k = t.Groups[1].Value[0]; return forms[words[m.Groups[t.Groups[1].Value].Value.ToLowerInvariant()][k]][t.Groups[2].Value[0]]; });
        }

        static void Note(string paragraph, int at, int length, string right, string why, bool sure, bool capitals, List<Slip> found)
        {
            string wrong = paragraph.Substring(at, length);
            if (right == null || right == wrong || string.Equals(right, wrong, StringComparison.OrdinalIgnoreCase) && wrong != wrong.ToLowerInvariant()) return;
            if (capitals) right = right.ToUpperInvariant();
            else if (char.IsUpper(wrong[0])) right = char.ToUpperInvariant(right[0]) + right.Substring(1);
            if (paragraph.IndexOf('\'') < 0) right = right.Replace('\'', '’');         // the apostrophe that Word types
            found.Add(new Slip(at, wrong, right, why, sure));
        }

        /// <summary>Spaces, full stops and capital letters.</summary>
        static void Marks(string paragraph, string text, char usual, List<Slip> found)
        {
            foreach (Match m in gap.Matches(text)) Near(paragraph, m.Index, m.Length, "", "nishan se pehle space nahi", found);
            foreach (Match m in close.Matches(text)) Near(paragraph, m.Index, m.Length, m.Value + " ", "nishan ke baad space", found);
            foreach (Match m in wide.Matches(text)) Near(paragraph, m.Index, m.Length, " ", "ek hi space", found);
            foreach (Match m in twice.Matches(text)) Near(paragraph, m.Index, m.Length, m.Value.Substring(1), "nishan do baar hai", found);
            if (usual != 'e' && usual != 'h' || !Regex.IsMatch(text, @"[.!?][""'”’)]*\s*$")) return;                     // a heading or a line of a list may start small
            foreach (Match m in small.Matches(text))
                if (m.Index == 0 || !Short(text, m.Index - 2))
                    found.Add(new Slip(m.Index, m.Value, char.ToUpperInvariant(m.Value[0]) + m.Value.Substring(1), "vaakya bade akshar se", true));
        }

        /// <summary>A mistake between two words, shown with these words.</summary>
        static void Near(string paragraph, int at, int length, string right, string why, List<Slip> found)
        {
            int a = at, z = at + length;
            while (a > 0 && Letter(paragraph[a - 1])) a--;
            while (z < paragraph.Length && (Letter(paragraph[z]) || z == at + length && ".,;:!?।".IndexOf(paragraph[z]) >= 0)) z++;
            found.Add(new Slip(a, paragraph.Substring(a, z - a), paragraph.Substring(a, at - a) + right + paragraph.Substring(at + length, z - at - length), why, true));
        }
    }
}
