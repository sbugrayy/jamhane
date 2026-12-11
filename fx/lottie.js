// Lottie oynatıcısı ayrı paket: yalnızca animasyonun bulunduğu bölüm yaklaşınca yüklenir.
import lottie from 'lottie-web/build/player/lottie_light.js';

window.jhLottie = lottie;
document.dispatchEvent(new Event('jh:lottie'));
