// Turkish copy. Same voice as English: specific, small-funny, sincere. Speech lines stay <= 60 characters.
import type { RequestKind, RivalId } from './types'
import type { GuardianLineKey, RivalLineKey, SysText } from './text.en'

export const RIVAL_INFO: Record<RivalId, { name: string; blurb: string; habit: string }> = {
  tansy: { name: 'Tansy', blurb: 'On yaşında ve dörtte üç. Anneannesinin yumurta rekorunun peşinde.', habit: 'Çitin arasına dalmadan önce tek bir parlak nota ıslık çalar.' },
  bram: { name: 'Bram', blurb: 'Her şeyi ölçer. Onu ürküten her şeyden özür diler.', habit: 'Geniş yoldan gider. Horultuya sıçrar, yine de yürür.' },
  nell: { name: 'Nell', blurb: 'Herkesin kaçışlarını defterine yazar.', habit: 'Senin son kaçışını sen kendin hatırlamazsın, o hatırlar.' },
}

export const RIVAL_LINES: Record<RivalId, Record<RivalLineKey, string[]>> = {
  tansy: {
    greet: [
      'Günaydın! Horoz göz kırpmadan kalktım.',
      'Ooo, sensin. İyi. Adil yarışı severim.',
      'Ben on yaşında ve dörtte üçüm, biliyor muydun?',
      'Anneannem bir günde on bir yumurta topladı. On bir!',
      '*tek bir parlak nota ıslık çalar* Isınıyorum sadece.',
      'Hızlı ayakkabıların var mı? Benimkiler hızlı, denedim.',
      'Güzel şapka. Benimki daha güzel. Bakma.',
      'Çitin etrafında üç tur attım bile. Isınma hareketi.',
    ],
    grab: [
      'Benim! Gözümle sahiplendim.',
      'Aldım! Şaşırma, ben hızlıyımdır.',
      'Cebime! Sıradaki!',
      'Ha! Anneannem bu kadar hızlı kapmamıştı.',
      'Bir tane daha, salı günkü skoru geçerim.',
      'Gömleğimin içinde, kıpırdıyor. Merhaba.',
      'Bu rekor hızı mı? Bence öyle.',
      'Kap ve kaç. Bütün sır bu.',
    ],
    tagged: [
      'Hey! O ısınma ebesiydi, gerçeği değil.',
      'Tamam, tamam, hızlısın. Şimdi sinirlendim.',
      'Ebelendim! Dizim bilerek yaptı bunu.',
      'Ben izin verdim. Çoğunlukla.',
      'Of, gururum. Bir daha yarışalım.',
      'Bu kadar sakin biri için çok hızlısın.',
      'Rövanş. Hemen şimdi. Hiç de pişman değilim.',
    ],
    tagYou: [
      'Ebe! Bugün yavaşsın, uykun mu var?',
      'Ebe! *ıslık* Yumurta kadar kolay.',
      'Yakaladım! On yaş ve dörtte üç yine iş başında.',
      'Ebe! Şimdi yumurta olma sırası sende.',
      'Ebe sensin, üstelik geridesin.',
      'Yakaladım! Anneannem gurur duyardı. Herhalde.',
      'Ebe! Dizlerime bu kadar koştuğumu söyleme.',
    ],
    caught: [
      'Pat! O çit fazla zıpır.',
      'Bekçi hile yaptı. Bakıyordu.',
      'Çatala dönüyorum. Peki. Peki!',
      'Bunu yazma. Nell, seni görüyorum.',
      'Islığım fazla yüksekti. Ders aldım.',
      'Bu sayılmaz. Ayakkabımı bağlıyordum.',
      'Ah. Neyse ki şapkam yerinde.',
    ],
    bank: [
      'Eve geldim! Tabloya yaz lütfen.',
      'Teslim! Kişisel rekor. Öncekini anma.',
      'Sağ salim, biraz da terli.',
      'Rekor defterine bir tane daha.',
      'Paspasıma bıraktım. Paspas onayladı.',
      'Bitti! Anneanne, not al.',
      'Teslimat tamam. Madalya istiyorum. Küçük olsun.',
    ],
    idle: [
      '*tek bir parlak nota ıslık çalar*',
      'Sence yumurtalar duyar mı? Bence duyar.',
      'Adımlarımı sayıyorum. Saymayı unuttum. Baştan.',
      'Çok kıpırtısız durursam çit beni göremez.',
      'Bağcıklarımı iki kere bağladım. Şans için.',
      'On bir yumurta. On bir. On ikiyi yapacağım.',
      'Şu hızlı bir bulut mu? Benimle yarışıyor.',
      'Ayağımı vuruyorum. Üstüne gitme.',
    ],
    dare: [
      'Sıradaki yumurtaya kadar yarışalım!',
      'Çite ilk varan çilekleri alır!',
      'Eve ilk ben gelirim. Bir çilek bahis!',
      'Gün batmadan üç yumurta. Hadi!',
      'Kaybeden kazananın şapkasını taşır. Hazır mısın?',
      'Üçe kadar sayıyorum. Bir. İki. Başladım!',
      'Beni bir kere yen, adını ıslıkla çalayım.',
      'Kısa yoldan gitmeye var mısın? Büyüğün yanından.',
    ],
  },
  bram: {
    greet: [
      'Ah! Merhaba. Pardon, merhaba.',
      'Günaydın. Çite kırk adım var.',
      'Çayırı ölçtüm. Dünden daha büyük.',
      'Cetvel getirdim. Yumurtalar için. Gülme.',
      'Pardon, seni korkuttum mu? Ben kendimi korkuttum.',
      'Güzel gün. Rüzgâr biraz kuzeybatıdan, sanırım.',
      'Lütfen önce sen. Yok, sen. Yok, ısrar ediyorum.',
      'Azıcık sıçradım. Neredeyse hiç.',
    ],
    grab: [
      'Aldım. Sıcak. Pardon, küçük yumurta.',
      'Kaldırdım. Çok dikkatle. İki elle.',
      'Yedi inç boyunda. Not alacağım.',
      'Affedersin yumurta. Geçiyorum.',
      'Bana teşekkür etti sanki. Belki rüzgârdı.',
      'Aldım! Şimdi beni korkutma lütfen.',
      'Göründüğünden ağırmış. Pardon.',
      'Atkıma sardım. Güvenlik için.',
    ],
    tagged: [
      'Ah! Pardon! Seni görmedim. Güzel ebe.',
      'Cık. Çok hızlıydı. Yumurtaya söyleme lütfen.',
      'Ebelendim. Toparlanma süremi ölçeceğim.',
      'Tamam. Haklısın. Yavaş olduğum için özür.',
      'Hem çok tatlısın hem çok hızlı.',
      'Ebe için teşekkürler. Ve özür dilerim.',
      'Titreyen dizlerimdi. Ben değil.',
    ],
    tagYou: [
      'Ebe! Pardon! Yani ebe. Pardon.',
      'Seni ebeledim. Aman. Sorun değil, değil mi?',
      'Ebe. Şimdi kaç lütfen. Nazikçe.',
      'Ebe! Ben de senin kadar şaşırdım.',
      'Ebe! Umarım yeterince kibar dokundum.',
      'Yakaladım! Affedersin. Pardon. Yakaladım.',
      'Ebe! Acele etme. Aslında et.',
    ],
    caught: [
      'Cık! Horladı! İyiyim. Pardon.',
      'Geniş yolu atladım. Hata buydu.',
      'Çatala dönüyorum. Herkesten özür.',
      'Bana baktı. Çok doğrudan. Durdum.',
      'Mesafeyi iki kere ölçmeliydim.',
      'Sanırım bağırdım. Azıcık. Pardon, çalılar.',
      'Kendime not: bir dahaki sefere daha geniş tur.',
    ],
    bank: [
      'Evde! Güvende! Pardon, çok fazla ev var da.',
      'Teslim. Üç yüz on iki adım. Temkinli rekoru.',
      'Başardım. Oturmak istiyorum.',
      'Yumurta iyi. Üç kere baktım.',
      'Teslim ettim! Ellerim sadece biraz titriyor.',
      'Güvende. Sessizce alkışla lütfen.',
      'O evde. Ben evdeyim. İkimiz de evdeyiz.',
    ],
    idle: [
      'Şu taşı ölçüyorum. Taş boyutunda.',
      'O horultu muydu? Yok. Midemdi. Pardon.',
      'Geniş yolu seviyorum. O da beni seviyor.',
      'Bu yamaçta elli iki yonca var. Elli üç.',
      'Cesur oluyorum. Çoğu kıpırdamadan durmak.',
      'Pardon, mırıldanıyordum. Aldırma.',
      'Bulutları sayıyorum. Sayıyı sürekli değiştiriyorlar.',
      'Sessiz kalırsam bekçiler de sessiz kalır. Herhalde.',
    ],
    dare: [
      'Yarış? Küçük bir tane. Çok hızlı olmasın. Pardon.',
      'Kısa yolu deneyebilirim. Belki. Yanında.',
      'Ben önden gideyim. Sadece bu seferlik. Bak lütfen.',
      'Nazik bir yarışa var mısın? Nazik!',
      'Önce eve gelen böbürlenmesin. Azıcık olur.',
      'Adil yarış? Ben geniş yoldan gideceğim. Adalet için.',
      'Kendime meydan okuyorum. Sen izle.',
      'Hazır mısın? Pardon. Başla. Pardon.',
    ],
  },
  nell: {
    greet: [
      'Yine sen.',
      'Dokuzuncu sayfa. Sen oradasın. Sorma.',
      'Günaydın. Geçen sefer sol kamıştan kaçmıştın.',
      'Kalem getirdim. Sonucu kendin çıkar.',
      'Hm. Dinlenmiş görünüyorsun. Not aldım.',
      'İyi, bir tanık. Birine ihtiyacım vardı.',
      'Ah, merhaba. Senin için yedi sayfam var.',
      'Aldırma bana. Yazmıyorum zaten.',
    ],
    grab: [
      'Ha. Not edildi.',
      'Bir. Ben senden iyi sayarım.',
      'Alındı. Saati yaz.',
      'Yumurta tamam. Bisküvi gibi kuru. İyi.',
      'Dünden üç saniye yavaştı.',
      '"Çaldı" ağır bir söz. Ödünç aldı. Sonsuza dek.',
      'Çantada. Çantaya bakma.',
      'Gözle. Öğren. Al.',
    ],
    tagged: [
      'Rövanş.',
      'Hm. Bir tane kaybettim. Kaydedeceğim.',
      'Şans. Not: şans.',
      'Beni ebeledin. Adını yazıyorum.',
      'Yine. Üçte iki. Yediden dördü.',
      'İlginç. Bu defterde yoktu.',
      'Peki. Bir yıldız alırsın. Küçük.',
    ],
    tagYou: [
      'Ebe.',
      'Ebe. Deftere bir kayıt daha.',
      'Ebe sensin. Şaşırmış gibi yap.',
      'Ebe. Dördüncü kez. Saydım.',
      'Ebe. Dokuzuncu sayfayı oku.',
      'Ebeledim. Bana bir rövanş borcun var.',
      'Ebe. Kişisel alma. Defterlik al.',
    ],
    caught: [
      'Hm.',
      'Yakalandım. Bu hafta ilk. Gülme.',
      'Beni gördü. Yazıyorum: beni gördü.',
      'Bekçiyi yanlış saydım. Olur. Hiç olmaz.',
      'Çatala dönüyorum. Bunu yazma.',
      'Pat. On ikinci sayfa, sağ alt köşe.',
      'Peki. Açıyı inceleyeceğim. Bu gece.',
    ],
    bank: [
      'Not edildi.',
      'Teslim. Bram\'dan bir fazla.',
      'Bitti. Sütunuma bir ekle.',
      'Eve geldim. Biraz geç. Kimseye söyleme.',
      'Teslim. Normal miktarda alkışla lütfen.',
      'Deftere girdi. Sıradaki.',
      'Bir planım vardı. İşe yaradı. Konuşmayalım.',
    ],
    idle: [
      '*deftere bir şeyler çiziktirir*',
      'Hâlâ düşünüyorum. Bölme.',
      'Herkesin bir huyu var. Seninki sol ayağın.',
      'Rövanşı severim. Rövanşı kazanmayı daha çok.',
      'Tansy ıslık çalar. Bram özür diler. Sen mırıldanırsın.',
      'Öğlene kadar bir kuramım olur. Belki.',
      'İzliyorum. Hep izliyorum. Çoğunlukla bulutları.',
      'Bu defter doldu. İkincisine başlıyorum.',
    ],
    dare: [
      'Dere. Şimdi.',
      'Rövanş. Beşte üç. Kalemi ben getiririm.',
      'Sen bana karşı. Paspasa son yumurtayı getiren kazanır.',
      'Aynı yolu iki kere kullanmaya cesaretin var mı?',
      'Yarış. Kaybeden kırtasiyeyi alır.',
      'Koş bakalım. Bütün gün var vaktim. Bir de defterim.',
      'Skorlar eşit değil. Düzelt.',
      'Bir yarış daha. Kayıt için.',
    ],
  },
}

export const RIVAL_STORY: Record<RivalId, { title: string; lines: string[] }[]> = {
  tansy: [
    { title: 'Anneannemin Rekoru', lines: ['Anneannem bir günde on bir yumurta topladı.', 'Kulübenin kapısında yazıyor. Tebeşirle.', 'Onu geçeceğim. Bir planım var.', 'Plan şu: koşmak. Hızlı.'] },
    { title: 'On Yaş ve Dörtte Üç', lines: ['Ben on yaş ve dörtte üçüm.', 'Anneannem bunu yaptığında on buçuktu.', 'Ben çeyrek büyüğüm. Yani çeyrek yavaşım.', 'Yaş öyle işlemez, Tansy. Sus.'] },
    { title: 'Islık', lines: ['Islığı bana anneannem öğretti.', 'Tek parlak nota, yol açık demek.', 'Aynı zamanda tedirgin olduğum anlamına gelir. Söyleme.', 'Benimle ıslık çal. Usulca. Bekçiler dinler.'] },
    { title: 'Dokuz Yumurta', lines: ['Dokuz! Kişisel rekor!', 'Hem ağlamak hem bağırmak istiyorum.', 'Sen peşimdeyken yaptım. Sağ ol. Çoğunlukla.', 'İki tane daha. İki! Belki yarın.'] },
    { title: 'On Bir', lines: ['On bir. Başardım. Başardım.', 'Anneannemin tam altına yazdım. Üstüne değil.', 'Anneannem berabere diyor. Ben peki diyorum.', 'Şimdi on iki istiyorum. Gel yarışalım.'] },
  ],
  bram: [
    { title: 'Geniş Yol', lines: ['Ben hep geniş yoldan giderim.', 'Kırk adım daha uzun. İki kere ölçtüm.', 'Ama sessiz. Bekçiler de daha tembel orada.', 'Korkak diyebilirsin. Ben titiz derim.'] },
    { title: 'Horultu', lines: ['O horultu arkamdaydı. Tam arkamda.', 'Sıçradım. Dört inç. Dosdoğru yukarı.', 'Kaçmadım. Bunun yazılmasını istiyorum.', 'Tamam. Azıcık kaçtım. Yan yan.'] },
    { title: 'Azıcık Cesur', lines: ['Ben cesur değilim. Yürümeye devam ediyorum.', 'Korkarak yürümek de bir cesaret, diyor Nell.', 'Nell bunu bir gerçek olarak söylüyor. İyilik olarak değil.', 'Ben yine de alıyorum.'] },
    { title: 'Kısa Yol', lines: ['Bugün kısa yoldan gittim.', 'Büyüğün yanından. Ona bakmadım.', 'Bacaklarım benimle gurur duyuyor. Midem pek değil.', 'Sonra bekçiden özür diledim. İç çekti.'] },
    { title: 'Ölçülmüş Cesaret', lines: ['Cesaret için bir cetvel yaptım.', 'Sadece bir sopa. Ama yanında durdum.', 'Bir sopa boyundayım. İyi bir sopa.', 'Benimle yarıştığın için sağ ol. Zahmet için pardon.'] },
  ],
  nell: [
    { title: 'Defter', lines: ['Evet, bir defter tutuyorum.', 'Her kaçışı yazıyor. Seninkiler mavi.', 'Casusluk yapmıyorum. Çalışıyorum.', 'Güzel bir sıçrayışın var. Onu da yazdım.'] },
    { title: 'Rövanşlar', lines: ['Sana bir kere yenildim. Bir kere.', 'Tesadüftü. Çok tutarlı bir tesadüf.', 'Rövanş istiyorum. Beşte üç.', 'Kazanırsam notlarımı sesli okursun.'] },
    { title: 'On İkinci Sayfa', lines: ['On ikinci sayfada sadece adın yazıyor.', 'Alt alta. Bir sütun boyunca.', 'Takıntılı değildim. Titizdim.', 'Şimdi bakmayı bırakabilirsin.'] },
    { title: 'Küçük Bir Taviz', lines: ['Düşündüğümden hızlısın.', 'Bunun kayda geçmesini istiyorum. Usulca.', 'Sana bir yıldız yaptım. Küçük. Çerçeveletme.', 'Tansy\'ye söyleme. Bunu ıslıkla çalar.'] },
    { title: 'Son Sayfa', lines: ['Sayfalarım bitti. Hayatımda ilk kez.', 'Son sayfayı yırttım. Senin için.', 'Üstünde "güzel yarıştı" yazıyor. Hepsi bu.', 'Yarın rövanş. Kalem getir.'] },
  ],
}

export const GUARDIAN_LINES: Record<string, Record<GuardianLineKey, string[]>> = {
  motherClover: {
    notice: ['Bir... iki... üç müydü o?', 'Yumurtalarımı kim sayıyor? Ben dışında?', 'Dokuz sayıyorum. On olmalıydı.', 'Küçük hırsız? Küçük... misafir?', 'Yoncam titriyor. Mm.', 'Sayabileceğim yerde dur.'],
    chase: ['Geri! Koy yerine! Geri, geri, geri!', 'On bir, on iki, sen listemdesin!', 'Onlar benim, yumurtalar da!', 'Yavaşla da seni sayayım!', 'Gel buraya, canım. Seni saymam lazım.', 'Ben sadece yumurtamı istiyorum!'],
    lost: ['Nereye gittin? On bir... on iki...', 'Boş ver. Yeniden sayarım.', 'Bir, iki, üç... kimi kovalıyordum?', 'Hm. Yonca biliyor. Söylemiyor.'],
    catch: ['Yakaladım. Sayıma bir tane daha.', 'Nazikçe şimdi. Yumurtayı bırak, canım.', 'Sayıldın. Çatala geri.', 'İşte. Dokuz olduğunu biliyordum.'],
    nap: ['Bir koyun, iki koyun... yumurta, yumurta...', 'Küçük bir sayış. Çok küçük.', '*horultu* ...on... *horultu*', 'Uyumuyorum. Sırayla düşünüyorum.'],
    shoo: ['Hadi git, sayıyorum.', 'Yürü, çok yumurtam var.', 'Yoncamdan çık lütfen. Nazikçe.', 'Kış. Kaldığım yeri şaşırtıyorsun.'],
    berry: ['Çilek mi? Bana mı? ...Hediye say.', 'Of, gerekmezdi. Yine de sayacağım.', 'Mm. Çilek. Bir tane. Sıkı tutacağım.', 'Peki. Bir yumurta ödünç alabilirsin. Bir.'],
  },
  oldPondmaw: {
    notice: ['Bir şey... dalgalanıyor...', 'Hissediyorum. Çamurda. Minik bir ayak.', 'Hm. Misafir. Misafirler nadiren erken gelir.', 'Göletimi kim karıştırıyor? Yavaşça söyle.', 'Kamışlar senden bahsetti.'],
    chase: ['Geliyorum... sana... doğru...', 'Koş istersen. Epey hızlıyım. Sonunda.', 'Dur. Kıpırdama. Lütfen. Neredeyse geldim.', 'Geçen salıdan beri kovalıyorum.', 'Bir gölü geçemezsin. Ancak sabrını aşabilirsin.'],
    lost: ['Nereye... gittin... küçüğüm...', 'Çamur seni unuttu. Ne kaba.', 'Gitti. Gelgit gibi. Yumurtalar gibi.', 'Hm. Hatırlarım. Bir süre.'],
    catch: ['İşte. Demiştim. Sonunda.', 'Yakalandın. Bu kadar havalı bakma.', 'Geri git, küçük dalga.', 'Ah. Sonunda. Bir mevsim sürdü. Belki iki.'],
    nap: ['Dinleneceğim. On yıl kadar.', 'Zzz... sessiz... dinliyorum... zzz...', 'Kısa bir uyku. Yumurtaya dokunma.', '*baloncuk* ...muhteşem... *baloncuk*'],
    shoo: ['Kamışlarımdan çık, küçük şey.', 'Gidiyor gibi bir halin var.', 'Yürü. Nazikçe. Beni de acele ettirme.', 'Git. Daha fazla düşünmeden önce.'],
    berry: ['Çilek. Ne güzel. Çok yavaş güzel.', 'Kabul ediyorum. Gölet kabul ediyor.', 'Hm. Tatlı. Eski günler gibi. Azıcık.', 'Bir yumurta al. Minik bir tane. Göleti uyandırma.'],
  },
  hushwing: {
    notice: ['Uyumuyordum. Gözlerimi dinlendiriyordum.', 'Hm? Kim o? Ben uyanıktım.', 'Onu gördüm. Kesinlikle gördüm.', 'Sessiz. Çok yüksek sesle düşünüyordum.', 'Dur. Ormanımda kim var?', 'Kim? ...Hu. Doğru. Ben.'],
    chase: ['Uyumuyordum, bunu yapamazsın!', 'Dur. Uyanığım. Çok uyanığım!', 'Kanatlar açık. Hem de çok açık!', 'Sen gürültülüsün. Ben sessizim. Gel buraya.', 'Bu bir şekerleme değil. Bu bir kovalamaca!', 'Hu-ah! Uyku takkeme bakma!'],
    lost: ['Nereye gittin? Ben uyanıktım o sırada.', 'Hm. Göz kırpmış olmalıyım.', 'Gitti mi? İzliyordum. Çoğunlukla.', 'Orman sır saklar. Ben de. Çoğunlukla.'],
    catch: ['Gördün mü? Uyanık. Çok uyanık.', 'Yakaladım! Hiç yorgun değildim.', 'Çatala geri. Ben burada olacağım. Uyanık.', 'İşte. Verimli oldu. Ve tetikte.'],
    nap: ['Uyumuyorum. Göz kapaklarımı şarj ediyorum.', 'Bir dakika. Odaklanmak için.', '*hafif bir hu* Onu duydum.', 'Kapattığımı kimseye söyleme.'],
    shoo: ['Kış. Yoğun bir bakma programım var.', 'Yürü. Nöbetteyim. Uyanık.', 'Çık. Dinleniyor olmam lazım. Yani gözlemliyorum.', 'Git. Uykusuzluk bölgemdesin.'],
    berry: ['Çilek mi? Tam yiyecektim. Uyanıkken.', 'Peki. Kabul. Uyanık ve tok.', 'Mm. Uyumuyorum. Sadece çiğniyorum.', 'Bir tane al. Görmedim. Dinleniyordum.'],
  },
  grumbleram: {
    notice: ['Hm? Pardon kaya. Seni görmemişim.', 'Mm. Misafir mi o? Pardon, pardon.', 'Merhaba kaya. Affedersin. Merhaba, küçük.', 'Ah. Ah. Bir şey söylemeliyim.', 'Affedersiniz. Kim o? Pardon!', 'Tepinmem için pardon. Pardon!'],
    chase: ['Pardon! Pardon! GEÇİYORUM!', 'Affedersin kaya! Pardon! Affedersin, sen!', 'Tepinmek istemiyorum! Ama işte buradayım!', 'Pardon uçurum! Pardon yumurta hırsızı!', 'Kişisel değil bu! Pardon!', 'TOS! Yani pardon! TOS! Pardon!'],
    lost: ['Hm. Pardon. Seni kaybettim. Pardon, kaya.', 'Nerede? Affedersin? Pardon, çakıl.', 'Gitti. İyi. Yani, pardon.', 'Burada durup özür dileyeceğim.'],
    catch: ['Yakaladım. Pardon. Bunun için pardon.', 'Yakalandın. Pardon. Çatala geri.', 'O bir tosluktu. Kibar bir tosluk.', 'Affedersin, seni geri koyacağım. Nazikçe.'],
    nap: ['Pardon, kaya. Sadece bir şekerleme.', 'Zzz... pardon... zzz...', 'Aldırma bana. Dinleniyorum. Pardon.', '*gümbürtü* ...pardon... *gümbürtü*'],
    shoo: ['Pardon ama lütfen git. Pardon.', 'Yürü bakalım. Bunun için üzgünüm.', 'Kış. Pardon. Kış.', 'İlerle. Affedersin. İlerle.'],
    berry: ['Çilek mi? Sağ ol. Şaşırdığım için pardon.', 'Bana mı? Pardon. Sağ ol.', 'Mm. Tatlı. Pardon kaya, bir ısırık alabilirsin.', 'Bir yumurta al. Pardon. Yani, sağ ol.'],
  },
}

export const VILLAGERS: { id: string; name: string; who: string }[] = [
  { id: 'hollis', name: 'Hollis Dede', who: 'Emekli çit ustası. Hâlâ her direği kibarca itip sınar.' },
  { id: 'wren', name: 'Wren', who: 'Kayıkçı. Teknesinin henüz nehri yok. Yine de hazır tutuyor.' },
  { id: 'pim', name: 'Muhtar Pim', who: 'On bir kişilik köyün muhtarı. Bunun için çok ciddi bir şapkası var.' },
  { id: 'dottie', name: 'Dottie Quill', who: 'Fırıncı. Her somuna ad verir, biri satılınca iç çeker.' },
  { id: 'fennel', name: 'Fennel', who: 'Hava gözcüsü. Bu yıl yağmuru iki kez doğru bildi.' },
  { id: 'osk', name: 'Osk', who: 'Çizmeci. Çizmelerle konuşur. İyi dinleyicilerdir.' },
  { id: 'marlow', name: 'Marlow Teyze', who: 'Kayıp eşya dolabının bekçisi. İçindeki her şey bir şekilde onun.' },
  { id: 'tibb', name: 'Tibb', who: 'Fener yakıcı. Karanlıktan korkar. Yine de harika yapar.' },
]

// Numbers take no plural in Turkish, and place names stay bare (no case suffix on foreign names)
const pick = (v: string[], n: number) => v[Math.abs(n) % v.length]

export const REQUEST_TEXT: Record<RequestKind, (target: string, need: number) => string> = {
  bringBiome: (t, n) => pick([
    `${t} bölgesinden ${n} yumurta getirir misin? Onlara bayılırım.`,
    `${t} bölgesinden ${n} yumurta lazım. Anlatmayacağım bir tarif için.`,
    `Yolun düşerse ${t} bölgesinden ${n} yumurta. Düşmezse de.`,
  ], n),
  bringMutation: (t, n) => pick([
    `${n} tane ${t} yumurta isterim. Nedenini sorma. Bir şapka için.`,
    `Bana ${n} ${t} yumurta getir. Rafa koyup bakacağım.`,
    `${n} ${t} yumurta, lütfen. Bu konuda son derece ciddiyim.`,
  ], n),
  cleanRun: (_t, n) => pick([
    `${n} yumurtayı eve görünmeden getir. Ben gözlerim kapalı izlerim.`,
    `${n} yumurtayı bekçilerin yanından sinsice geçir. Sanki doğum günümmüş gibi parmak ucunda.`,
    `Görünmeden ${n} yumurta, lütfen. Yumuşak ayakkabı giy.`,
  ], n),
  hatchSpecies: (t, n) => pick([
    `${n} tane ${t} çıkar. Adlarını koydum bile. Onlara söyleme.`,
    `${n} ${t} ile tanışmak isterim. Düzgünce. Çay eşliğinde.`,
    `${t}: ${n} adet, çıkmış ve mutlu. Ben burada bekliyorum.`,
  ], n),
  tagRival: (t, n) => pick([
    `${t} ile ${n} kez ebelemece oyna. Nazikçe. Saygılı bir ebe olsun.`,
    `${t} ile ${n} kez ebelemece oynar mısın? Gururunun egzersize ihtiyacı var.`,
    `${t} hava atıp duruyor. Ona ${n} kez ebe ol.`,
  ], n),
  patTimes: (_t, n) => pick([
    `Yaratıklarını ${n} kez sev. Bana manalı manalı bakıp duruyorlar.`,
    `${n} sevme, lütfen. Eşit paylaştır.`,
    `Yaratıklarını ${n} kez sev. Bana ilaç olduğunu söylediler.`,
  ], n),
  earnCoins: (_t, n) => pick([
    `Benim için ${n} para kazan, yapabilirsen. Çatı onarım bekliyor.`,
    `Çok küçük bir kapı almak için ${n} para lazım. Kazanabilir misin?`,
    `${n} para getir. Bir planım var. Öğle yemeğini içeriyor.`,
  ], n),
}

export const TUTORIAL: string[] = [
  'Kuzeye, çayıra doğru yürü.',
  'Bir yuvadan yumurta al.',
  'Paspasına kadar eve getir.',
  'Hazır olunca kuluçka makinesine dokun.',
  'Yeni arkadaşını bir sev.',
]

export const HINTS: string[] = [
  'Gizlenmek için uzun otlarda yavaş yürü.',
  'Bekçiler başlarını çevirir. Üçe kadar say, sonra git.',
  'Aynı yoldan iki kez gitme. Hatırlarlar.',
  'Elindeki bir çilek huysuz bir bekçiyi yatıştırabilir.',
  'Yumurtalar göründüğünden ağır. Kararlı yürü.',
  'Gece yumurtaları yıldızlı. Daha değerliler.',
  'Yağmurdan sonra yosunlu yumurtalar çıkar. Çizme giy.',
  'Şafak yumurtaları çiğli. Erken kalkan pırıltı bulur.',
  'Altın yumurtalar çok nadir. Çığlık atma. Çığlığı duyarlar.',
  'Sevgi bağı artırır. Bağ geliri artırır. Sevecen ol.',
  'Evdeki yaratıklar sen yokken para kazanır.',
  'Rakipler seni ebeler. Sen de onları ebele. Nezaket bu.',
  'Yakalanırsan sadece yumurtayı kaybedersin. Kimse incinmez.',
  'Temiz tur, kimsenin seni görmediği tur demek. Sessizlik kazandırır.',
  'Neredeyse hazır olanı görmek için kuluçka makinelerine bak.',
  'Kayalıklar dik. Bir nefes al. Sonra merdivenden çık.',
  'Bekçiler bazen uyuklar. Kişisel alma.',
  'Rica notları para ve çilekle öder. İki kere oku.',
  'Koşmak gürültü yapar. Parmak ucunda yürümek dost kazandırır.',
  'Her zaman eve koşabilirsin. Ev en güvenli yerdir.',
]

export const HATCH_LINES: string[] = [
  'Merhaba, sen.',
  'Ah! İşte buradasın.',
  'Hoş geldin. Paspasa dikkat.',
  'Şu yüze bak hele.',
  'Ah. Gerçeksin.',
  'Selam. Ben de biraz yapış yapışım.',
  'Çok güzel çıkmışsın. Çok.',
  'Merhaba. Tam senden bahsediyorduk.',
  'Dikkat, kabuk parçaları. Merhaba!',
  'Tam doğru boyuttasın.',
  'Sana bir yer ayırdım. Tam burada.',
  'Evine hoş geldin. Paspası yeme.',
  'Bak, gözleri var!',
  'Günaydın, küçüğüm.',
  'Geldin. Endişelenmeye başlamıştım.',
  'Merhaba. Çilekleri getiren benim.',
  'Acele etme. Bir gerin.',
  'İlk gün. Şimdiye kadar harikasın.',
  'Çok yenisin. Çok mutluyum.',
  'Merhaba. Evet, bütün ev bu.',
]

const LETTER_OPEN: ((t: string) => string)[] = [
  (t) => `Yaklaşık ${t} yoktun. Ev bütün kaldı, neredeyse.`,
  (t) => `Sen yokken ${t} geçti. Kimse fark etmedi. Yaratıklar etti.`,
  (t) => `${t} sonra paspas yokluğuna iyice alıştı.`,
]
const LETTER_FROM = ['Hollis Dede', 'Wren', 'Muhtar Pim', 'Dottie Quill', 'Marlow Teyze']

export const LETTER = (r: { seconds: number; coins: number; readyEggs: number }): { from: string; body: string } => {
  const mins = Math.max(1, Math.round(r.seconds / 60))
  const t = mins >= 90 ? `${Math.round(mins / 60)} saat` : `${mins} dakika`
  const open = LETTER_OPEN[(mins + r.readyEggs) % LETTER_OPEN.length](t)
  const coins = r.coins <= 0
    ? 'Para konusunda bildirecek bir şey yok, bu da bir bilgi.'
    : r.coins < 50
      ? `Arkadaşların ${r.coins} para kazandı. Derli toplu küçük bir yığın.`
      : `Arkadaşların ${r.coins} para kazandı. Sessizce gurur duyuyorlar.`
  const eggs = r.readyEggs > 0
    ? `${r.readyEggs} yumurta hazır, kibarca bekliyor.`
    : 'Henüz hazır yumurta yok, ama üzerinde çalışıyorlar.'
  return { from: LETTER_FROM[(mins + r.coins) % LETTER_FROM.length], body: `${open} ${coins} ${eggs}` }
}

export const STAMPS: Record<string, string> = {
  firstHatch: 'İlk Çıkış',
  cleanRun: 'Görünmez',
  nearMiss: 'Oh Be',
  firstGolden: 'Parlak Bir Şey',
  firstStarry: 'Baykuş Yumurtası',
  firstMossy: 'Parmak Arası Çamur',
  firstDewy: 'Erkenci Kuş',
  bond5: 'En İyi Arkadaşlar',
  tagBack: 'Ebe Sensin',
  allMeadow: 'Çayır Müdavimi',
  allMarsh: 'Bataklık Şapırdatıcısı',
  allWoods: 'Orman Fısıldayıcısı',
  allBluffs: 'Kayalık Tırmanıcısı',
  'hatch:buttonback': 'Merhaba, Buttonback',
  'hatch:tasselhop': 'Merhaba, Tasselhop',
  'hatch:cloverhorn': 'Merhaba, Cloverhorn',
  'hatch:siltpuff': 'Merhaba, Siltpuff',
  'hatch:cupbill': 'Merhaba, Cupbill',
  'hatch:lanternfin': 'Merhaba, Lanternfin',
  'hatch:spooltail': 'Merhaba, Spooltail',
  'hatch:needleowl': 'Merhaba, Needleowl',
  'hatch:duskloom': 'Merhaba, Duskloom',
  'hatch:pebbletoe': 'Merhaba, Pebbletoe',
  'hatch:fanram': 'Merhaba, Fanram',
  'hatch:kitecrest': 'Merhaba, Kitecrest',
}

export const UI_TEXT = {
  carryPrompt: 'Eve götür!',
  grabPrompt: 'Al',
  patPrompt: 'Sev',
  tapIncubator: 'Çıkarmak için dokun',
  caught: [
    'Pat. Çatala geri.',
    'Görüldün. Yumurta burada kalıyor.',
    'Yakalandın. Kimse incinmedi. Herkes iç çekiyor.',
    'Çatala geri dön.',
    'Çok yavaş. Ya da çok gürültülü. Belki ikisi.',
    'Bekçi yumurtanı toplayıp kaldırdı.',
  ],
  caughtBy: '{name} yakaladı',
  cleanRun: 'Temiz tur! Kimse seni görmedi.',
  nearMiss: 'Oh be. Kıl payı.',
  banked: 'Yumurta teslim!',
  bankedMany: '{n} yumurta teslim!',
  tagged: 'Ebelendin!',
  taggedBack: 'Sen de ebele!',
  biomeLocked: {
    meadow: 'Çayır herkese açık.',
    marsh: 'Glassreed Marsh henüz sana hazır değil. Biraz daha para kazan.',
    woods: 'Moonpine Woods için daha çok para lazım. Bir de cesur ayakkabılar.',
    bluffs: 'Cinderstep Bluffs şimdilik çok dik. Biriktirmeye devam et.',
  },
  offlineLetterTitle: 'Sen yokken gelen mektup',
  collect: 'Topla',
  close: 'Kapat',
  back: 'Geri',
  ok: 'Tamam',
  cancel: 'Vazgeç',
  confirm: 'Eminim',
  tabs: { home: 'Ev', creatures: 'Yaratıklar', eggs: 'Yumurtalar', requests: 'Rica Notları', stamps: 'Pullar', settings: 'Ayarlar' },
  titles: {
    creatures: 'Yaratıkların',
    eggs: 'Kuluçka Makineleri',
    requests: 'Rica Notları',
    stamps: 'Pul Defteri',
    settings: 'Ayarlar',
    shop: 'Dükkân',
    rivals: 'Rakipler',
  },
  empty: {
    creatures: 'Henüz yaratık yok. Onları yumurtalar yapar.',
    eggs: 'Hiçbir şey çıkmıyor. Git bir yumurta bul.',
    requests: 'Kimsenin bir şeye ihtiyacı yok. Şüpheli.',
    stamps: 'Henüz pul yok. Git bir şeyler yap.',
  },
  confirmDialog: {
    reset: 'Baştan başlansın mı? Yaratıkların seni özler.',
    release: 'Bu yaratığa veda edilsin mi?',
    spend: '{n} para harcansın mı?',
  },
  settings: {
    sound: 'Ses',
    music: 'Müzik',
    haptics: 'Titreşim',
    quality: 'Grafik',
    qualityLow: 'Pil tasarrufu',
    qualityHigh: 'Gösterişli',
    language: 'Dil',
    reset: 'Baştan başla',
  },
}

// Quirk and welcome copy keyed by creature/guardian id and biome id; creatures.ts applies these when LANG is 'tr'
export const QUIRK_TR: Record<string, string> = {
  buttonback: 'Düşen yaprakları tek bir derli toplu yığına iter, sonra üstüne oturur.',
  tasselhop: 'Yatmadan önce yatağına iki kez pat pat vurur. Gerginse üç kez.',
  cloverhorn: 'Her şeye giderken yolda yoncayı koklamak için durur.',
  siltpuff: 'Her su damlasına minik bir vraklamayla cevap verir, soru olabilir diye.',
  cupbill: 'Bulduğu her çakıl taşını yıkar. En temizini kanadının altında saklar.',
  lanternfin: 'Yanındaki uyuklarsa yelkenini kısar. Geri açmayı unutur.',
  spooltail: 'Kuyruğunu battaniye gibi sarar, hava sıcakken bile.',
  needleowl: 'Her eğrelti hışırtısında başını yana eğer. Ne olduğunu hiç öğrenemedi.',
  duskloom: 'Sabah olunca kanatlarıyla yüzünü kapatır, sanki sabah kaba bir şey söylemiş gibi.',
  pebbletoe: 'Her şekerlemeden önce iki taşı dener, hep sıcak olanı seçer.',
  fanram: 'Çenesini kaşımak için rüzgâra yaslanır. Rüzgâr yoksa rüzgârı bekler.',
  kitecrest: 'Her süzülüşten önce üç küçük sıçrayış provası yapar. Bazen sadece sıçrar.',
  motherClover: 'Yumurtalarını yüksek sesle sayar. Dörtte şaşırır, baştan başlar.',
  oldPondmaw: 'On bir yazdır aynı nilüfer şapkayı takıyor. Şapkanın adı var. Söylemiyor.',
  hushwing: 'Bütün gün uyur, yine de "gözlerimi dinlendiriyordum" der.',
  mistlewick: 'Sadece şafakta çıkar. Kanatlarındaki çiyi en yakındakine silkeler, sonra gururla etrafa bakar.',
  puddlequill: 'Dikenleri yağmur damlası biçiminde. Bilerek yağmurda durur ve buna banyo der.',
  lanterncub: 'Fener Gecesi doğar, kuyruk ucu parlar. Her ışığın peşinden gider, uzaktaki ay dahil.',
  starhoof: 'Benekleri Kayalık göğüyle aynı. Her gece kontrol eder, hâlâ aynılar.',
  grumbleram: 'Dümdüz çizgiler halinde hücum eder ve karşılaştığı her kayadan özür diler.',
}

export const WELCOME_TR: Record<string, string> = {
  meadow: 'Cloverbank Meadow. Horultuya dikkat.',
  marsh: 'Glassreed Marsh. Pondmaw suyun öbür ucunu bile görür.',
  woods: 'Moonpine Woods. Hushwing gündüz uyur. Çoğunlukla.',
  bluffs: 'Cinderstep Bluffs. Grumbleram sadece düz çizgiyle hücum eder.',
}

/** Village projects and yard upgrades (names + blurbs), applied by src/data/economy.ts when LANG === 'tr'. */
export const PROJECT_TR: Record<string, { name: string; blurb: string; by?: string }> = {
  hedgeGap: { by: 'Tansy', name: 'Çit Aralığını Buda', blurb: 'Tansy çitin içinden kestirme olduğuna yemin ediyor. Var. Sadece epey dikenli.' },
  boardwalk: { by: 'Kayıkçı Wren', name: 'İskeleyi Onar', blurb: 'Üç tahta eksik, biri de aslında kapı. Onar, bataklık açılsın.' },
  porchSwing: { by: 'Hollis Dede', name: 'Sundurma Salıncağı Yap', blurb: 'Ağıl bekleyen yaratıklar güzel bir yerde otursun. Hollis\'in salıncaklar hakkında fikirleri var.' },
  lanterns: { by: 'Nell', name: 'Fener Yolunu Yak', blurb: 'Nell bahardan beri bunun için reçel kavanozu biriktiriyor. Orman açılsın.' },
  bigBell: { by: 'Muhtar Pim', name: 'Büyük Çanı As', blurb: 'Çalınca kaçak altın yumurtalar ortaya çıkmaya başlar. Kimse nedenini bilmiyor. Pim gelenek diyor.' },
  ladder: { by: 'Bram', name: 'İp Merdiveni As', blurb: 'Bram uçurumu iki kez, ipi üç kez ölçtü. Kayalıklar açılsın.' },
}
export const UPGRADE_TR: Record<string, { name: string; blurb: string }> = {
  pens: { name: 'Bir Ağıl Daha', blurb: 'Bahçende bir yaratığa daha yer.' },
  nursery: { name: 'İkinci El Kuluçka Makinesi', blurb: 'Aynı anda iki yumurta kuluçkala. Sonra üç.' },
  lamp: { name: 'Sıcak Lamba', blurb: 'Her seviyede yumurtalar %12 daha hızlı çatlar.' },
  paws: { name: 'Sessiz Patiler', blurb: 'Bekçiler seni daha geç fark eder.' },
  sneakers: { name: 'Çevik Ayakkabılar', blurb: 'Her seviyede %4 daha hızlı koş. Bekçiler yine de daha hızlı.' },
  pockets: { name: 'Derin Cepler', blurb: 'Bir böğürtlen daha taşı.' },
}

export const SYS: SysText = {
  unlock: {
    firstGolden: 'Ayçiçeği bere rengi', allMeadow: 'Yonca bere rengi', allMarsh: 'Su birikintisi bere rengi',
    allWoods: 'Alacakaranlık bere rengi', allBluffs: 'Kor bere rengi', bond5: 'Bulut bere rengi', nearMiss: 'Burun farkı bere rengi',
    'dare:hat:bow': 'Tansy\'nin fiyongu', 'dare:colour:#ff4d6d': 'Çilek pembesi', 'dare:colour:#3fd0c9': 'Gölet turkuazı',
    'dare:hat:cap': 'Bram\'ın yassı kasketi', 'dare:colour:#3d8bff': 'Rıhtım mavisi', 'dare:colour:#ffd23f': 'Hardal sarısı',
    'dare:hat:straw': 'Nell\'in hasır şapkası', 'dare:colour:#7ed957': 'Eğrelti yeşili', 'dare:colour:#e0359b': 'Böğürtlen eflatunu',
  },
  streak: {
    motherClover: 'Üst üste üç. Anne Yonca bunu artık kişisel almaya başladı.',
    oldPondmaw: 'Üst üste üç. Yaşlı Pondmaw nilüfer şapkasını iki kez kontrol etti.',
    hushwing: 'Üst üste üç. Hushwing hiçbir şey duymadı. Yine.',
    grumbleram: 'Üst üste üç. Grumbleram yanlış çimenliğe tepiniyor.',
  },
  mutation: { plain: 'Sade', dewy: 'Çiyli', mossy: 'Yosunlu', starry: 'Yıldızlı', golden: 'Altın' },
  projectDone: (name) => `${name}: tamam!`,
  requestDone: (by) => `${by} memnun: istek tamam!`,
  dareToast: (who, biome) => `${who} sana meydan okuyor: ${biome} bölgesindeki kurdelalı yumurta.`,
  runaway: (biome) => `${biome} bölgesinde kaçak bir altın yumurta zıplıyor!`,
  epicFirst: (name) => `Bir ${name}. Fennel, bir tanesinin sadece çizimini görmüştü, diyor.`,
  homeSweet: 'Evim evim güzel evim',
  errand: (mut) => `${mut} görev`,
  needsFirst: (name) => `Önce "${name}" gerekli.`,
  hatchFirst: (need, have) => `Önce ${need} yaratık çıkar (${have}/${need}).`,
  needsCoins: (n) => `${n} altın gerekli.`,
  already: 'Zaten tamam.',
  unknownProject: 'Bilinmeyen proje.',
  stillToDo: (names) => `Yapılacaklar: ${names}.`,
  noFeather: 'Sürü henüz bir tüy kazanmadı. Kulübeleri biraz daha meşgul tut.',
  keeps: ['Kitap ve pullar', 'Gardırop', 'Dost geçmişi', 'Rakip hikâyeleri', 'Tüyler: her biri +%5 gelir, +%2 kuluçka hızı'],
  resets: ['Altın ve böğürtlenler', 'Kulübeler, veranda ve kuluçka makineleri', 'Köy projeleri', 'Derin Cepler ve Sessiz Patiler dışındaki yükseltmeler', 'Açık istekler'],
  perks: ['Çit aralığı budanmış başlar', 'İki kuluçka makinesiyle başla', 'Altın yumurta iki kat daha olası'],
}
