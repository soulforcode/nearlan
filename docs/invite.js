// Invite page. The room code is only in the part of the address after "#", which browsers never send to the server.
const T = {
  en: ["You're invited to a Nearlan room", 'Press the button to join. Nearlan opens and asks you before entering.', 'Open in Nearlan', 'Copy code', 'Copied', "Don't have Nearlan yet? Download it, open it and enter the code.", 'Download for Windows', 'Join only if you know who sent you this link.', 'Play LAN games with friends', 'Nearlan puts you and your friends on the same local network over the internet.'],
  tr: ['Bir Nearlan odasına davetlisin', 'Katılmak için düğmeye bas. Nearlan açılır ve girmeden önce sana sorar.', "Nearlan'da aç", 'Kodu kopyala', 'Kopyalandı', 'Nearlan sende yok mu? İndir, aç ve kodu yaz.', 'Windows için indir', 'Yalnızca linki göndereni tanıyorsan katıl.', 'Arkadaşlarınla LAN oyunları oyna', 'Nearlan seni ve arkadaşlarını internet üzerinden aynı yerel ağda buluşturur.'],
  es: ['Te han invitado a una sala de Nearlan', 'Pulsa el botón para unirte. Nearlan se abre y te pregunta antes de entrar.', 'Abrir en Nearlan', 'Copiar código', 'Copiado', '¿Aún no tienes Nearlan? Descárgalo, ábrelo y escribe el código.', 'Descargar para Windows', 'Únete solo si conoces a quien te envió este enlace.', 'Juega en LAN con tus amigos', 'Nearlan os pone a ti y a tus amigos en la misma red local a través de internet.'],
  pt: ['Você foi convidado para uma sala do Nearlan', 'Clique no botão para entrar. O Nearlan abre e pergunta antes de entrar.', 'Abrir no Nearlan', 'Copiar código', 'Copiado', 'Ainda não tem o Nearlan? Baixe, abra e digite o código.', 'Baixar para Windows', 'Entre só se você conhece quem enviou este link.', 'Jogue em LAN com amigos', 'O Nearlan coloca você e seus amigos na mesma rede local pela internet.'],
  de: ['Du bist in einen Nearlan-Raum eingeladen', 'Klicke zum Beitreten auf den Button. Nearlan öffnet sich und fragt dich vorher.', 'In Nearlan öffnen', 'Code kopieren', 'Kopiert', 'Noch kein Nearlan? Lade es herunter, öffne es und gib den Code ein.', 'Für Windows herunterladen', 'Tritt nur bei, wenn du weißt, wer dir den Link geschickt hat.', 'LAN-Spiele mit Freunden', 'Nearlan bringt dich und deine Freunde über das Internet in dasselbe lokale Netzwerk.'],
  fr: ['Tu es invité dans un salon Nearlan', "Clique sur le bouton pour rejoindre. Nearlan s'ouvre et te demande avant d'entrer.", 'Ouvrir dans Nearlan', 'Copier le code', 'Copié', "Pas encore Nearlan ? Télécharge-le, ouvre-le et saisis le code.", 'Télécharger pour Windows', "Rejoins seulement si tu connais la personne qui t'a envoyé ce lien.", 'Joue en LAN avec tes amis', 'Nearlan te met avec tes amis sur le même réseau local à travers internet.'],
  it: ["Hai un invito per una stanza Nearlan", 'Premi il pulsante per entrare. Nearlan si apre e prima ti chiede conferma.', 'Apri in Nearlan', 'Copia codice', 'Copiato', 'Non hai ancora Nearlan? Scaricalo, aprilo e scrivi il codice.', 'Scarica per Windows', 'Entra solo se conosci chi ti ha mandato questo link.', 'Gioca in LAN con gli amici', 'Nearlan mette te e i tuoi amici nella stessa rete locale tramite internet.'],
  ru: ['Вас пригласили в комнату Nearlan', 'Нажмите кнопку, чтобы войти. Nearlan откроется и сначала спросит вас.', 'Открыть в Nearlan', 'Копировать код', 'Скопировано', 'Ещё нет Nearlan? Скачайте его, откройте и введите код.', 'Скачать для Windows', 'Входите, только если знаете, кто прислал ссылку.', 'Играйте по LAN с друзьями', 'Nearlan объединяет вас и друзей в одну локальную сеть через интернет.'],
  ja: ['Nearlanの部屋に招待されています', 'ボタンを押すとNearlanが開き、入る前に確認します。', 'Nearlanで開く', 'コードをコピー', 'コピーしました', 'Nearlanをお持ちでない場合は、ダウンロードして開き、コードを入力してください。', 'Windows版をダウンロード', 'リンクを送った人を知っている場合だけ参加してください。', '友達とLANゲームを遊ぼう', 'Nearlanはインターネット越しに、あなたと友達を同じローカルネットワークにつなぎます。'],
  ko: ['Nearlan 방에 초대되었습니다', '버튼을 누르면 Nearlan이 열리고 들어가기 전에 물어봅니다.', 'Nearlan에서 열기', '코드 복사', '복사됨', '아직 Nearlan이 없나요? 내려받아 열고 코드를 입력하세요.', 'Windows용 다운로드', '링크를 보낸 사람을 아는 경우에만 참가하세요.', '친구들과 LAN 게임을 즐기세요', 'Nearlan은 인터넷을 통해 나와 친구들을 같은 로컬 네트워크로 연결합니다.'],
  zh: ['你被邀请加入 Nearlan 房间', '点击按钮加入。Nearlan 会打开，并在进入前询问你。', '在 Nearlan 中打开', '复制代码', '已复制', '还没有 Nearlan？下载并打开它，然后输入代码。', '下载 Windows 版', '只有认识发送链接的人时才加入。', '和朋友一起玩局域网游戏', 'Nearlan 通过互联网把你和朋友连到同一个局域网。'],
};
const lang = (navigator.languages ?? [navigator.language]).map((l) => String(l).slice(0, 2).toLowerCase()).find((l) => Object.hasOwn(T, l)) ?? 'en';
const [title, sub, open, copy, copied, noapp, download, safe, homeTitle, homeSub] = T[lang];
const $ = (id) => document.getElementById(id);

function show() {
  const m = /^#((?:[0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4})$/.exec(location.hash.toUpperCase());
  document.documentElement.lang = lang;
  document.title = m ? title : 'Nearlan';
  $('title').textContent = m ? title : homeTitle;
  $('sub').textContent = m ? sub : homeSub;
  $('open').textContent = open;
  $('copy').textContent = copy;
  $('noapp').textContent = m ? noapp : '';
  $('download').textContent = download;
  $('safe').textContent = safe;
  $('safe').hidden = $('actions').hidden = $('code').hidden = !m;
  if (!m) return;
  $('code').textContent = m[1];
  $('open').href = `nearlan://katil/${m[1]}`;
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(m[1]); $('copy').textContent = copied; } catch { getSelection().selectAllChildren($('code')); } };
}
addEventListener('hashchange', show);
show();
