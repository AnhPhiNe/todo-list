/* Danh sách nhạc của Nhịp trên SoundCloud, chép sẵn để hiện được tên bài trước khi mở trình phát.
 * Khi trình phát mở, danh sách thật ở SoundCloud được ưu tiên (xem nhanDs trong index.ts), nên thêm bớt bài ở đó là app theo. */
export interface Bai { id: number; ten: string; ai: string; /** mili giây, 0 là chưa biết */ dai: number; link: string }

export const DS_API = 'https://api.soundcloud.com/playlists/2350748613';
export const DS_TRANG = 'https://soundcloud.com/fee-a-130073255/sets/nhip';
/** Sao Mình Chưa Nắm Tay Nhau: bài mở đầu */
export const BAI_DAU = 2402152398;

export const DS_BAI: readonly Bai[] = [
  { id: 2247179324, ten: 'nơi này có anh piano', ai: 'phuc hoang', dai: 278746, link: 'https://soundcloud.com/phuc-hoang-390591692/n-i-n-y-c-anh-piano-mp3' },
  { id: 1553907808, ten: 'Mùa hè của Peppa (佩奇的夏天)', ai: 'owen.', dai: 265964, link: 'https://soundcloud.com/th-o-nhi-915646238/m-a-h-c-a-peppa' },
  { id: 1378307782, ten: 'Falling You (Chiếc Bật Lửa Và Váy Công Chúa Ost)', ai: 'Nhun Nhun', dai: 222306, link: 'https://soundcloud.com/nhun-nhun-298692998/falling-you' },
  { id: 1378307797, ten: 'Vòng Tuần Hoàn Tình Yêu (Chiếc Bật Lửa Và Váy Công Chúa Ost)', ai: 'Nhun Nhun', dai: 195465, link: 'https://soundcloud.com/nhun-nhun-298692998/v-ng-tu-n-ho-n-t-nh-y-u' },
  { id: 1737334881, ten: '《 Thiếu Niên Hoa Hồng- 玫瑰少年》- Vương Tĩnh Văn 王靖雯', ai: 'Hoa Muội', dai: 231646, link: 'https://soundcloud.com/lyn-chan-14397241/thi-u-ni-n-hoa-h-ng-v-ng-t-nh' },
  { id: 1403376511, ten: 'Một Đường Nở Hoa • Ôn Dịch Tâm ♪ (路生花 • 温奕心)', ai: '黄武', dai: 255629, link: 'https://soundcloud.com/nh-n-ph-m-377477304/vietsub-m-t-ng-n-hoa-n-d-ch-2' },
  { id: 832502620, ten: 'Có Thể Hay Không? / 可不可以? (抖音热歌)', ai: 'Ngọc Huyền', dai: 240973, link: 'https://soundcloud.com/zac9xzch3nvc/co-the-hay-khong' },
  { id: 270597700, ten: 'Sứ Thanh Hoa - Tây Qua Jun ft. Thuận Tử', ai: 'Tiểu Thư Nhi', dai: 236939, link: 'https://soundcloud.com/ti-u-th-nhi-1/su-thanh-hoa-tay-qua-jun' },
  { id: 1000222309, ten: 'Bạch Nguyệt Quang Và Nốt Chu Sa - White Moonlight And Cinnabar Moles', ai: 'Nguyen Trong Hau', dai: 183019, link: 'https://soundcloud.com/nguyen-trong-hau/bach-nguyet-quang-va-not-chu-sa-white-moonlight-and-cinnabar-moles' },
  { id: 1426430572, ten: 'Xanh lục (绿色) - Trần Tuyết Ngưng (陈雪娥)', ai: '陈黄英', dai: 265984, link: 'https://soundcloud.com/hoang-hoang-486664250/xanh-l-c-tr-n-tuy-t-ng-ng-3' },
  { id: 2252666273, ten: 'Cỏ Dại Và Hoa Dành Dành - F47 Cover x Đặng Thanh Tuyền Chạm Music Box', ai: 'Jangtranh', dai: 243229, link: 'https://soundcloud.com/jangtranh/co-dai-va-hoa-danh-danh-f47-cover-x-dang-thanh-tuyen-cham-music-box-1' },
  { id: 1709851422, ten: 'Gói gọn hồi ức trao cho anh Vương Nhị Lãng 把回忆拼好给你 王貳浪(Loop)', ai: 'Bamboo✪', dai: 1095562, link: 'https://soundcloud.com/ituyubbtpb3q/yyu' },
  { id: 1085225854, ten: 'Gió Nổi Lên Rồi - Châu Thâm', ai: 'sam.shoes', dai: 308812, link: 'https://soundcloud.com/th-i-ph-ng-nguy-n-473234368/gi-n-i-l-n-r-i-ch-u-th-m' },
  { id: 734075491, ten: 'ĐÔNG MIÊN - TƯ NAM', ai: 'rena.so.lazy', dai: 268120, link: 'https://soundcloud.com/renasolazy/dong-mien-tu-nam' },
  { id: 737760592, ten: 'Sau Khi Anh Đi / Tiểu Mị', ai: '인진', dai: 247153, link: 'https://soundcloud.com/nh-n-tr-n-224438070/sau-khi-anh-di-tieu-mi' },
  { id: 701511604, ten: 'Mạc Vấn Quy Kỳ - Tưởng Tuyết Nhi | 莫问归期 - 蒋雪儿', ai: 'Hòa Không', dai: 219501, link: 'https://soundcloud.com/user8195090/mac-van-quy-ky-tuong-tuyet-nhi' },
  { id: 961019575, ten: 'DU KINH', ai: 'npn', dai: 225976, link: 'https://soundcloud.com/nguyen-phuong-ninh-300909219/du-kinh' },
  { id: 513592371, ten: 'HongKong1', ai: 'yu.', dai: 264893, link: 'https://soundcloud.com/dung-hi-n-ng/hongkong1-nguyen-trong-tai' },
  { id: 864453052, ten: 'Cô Phương Tự Thưởng - Dương Tiêu Tráng || 孤芳自赏 - 杨小壮', ai: 'namustan', dai: 237069, link: 'https://soundcloud.com/user-15298203/co-phuong-tu-thuong-duong-tieu-trang-1' },
  { id: 74788539, ten: 'Viên Đá Nhỏ - Hải Băng', ai: 'shall_we_play_a_game', dai: 322318, link: 'https://soundcloud.com/shall_we_play_a_game/vien-da-nho-hai-bang' },
  { id: 2091618009, ten: 'Phép Màu (Đàn cá gỗ OST) - MAYDAYs ft. Minh Tốc', ai: 'bắp', dai: 283366, link: 'https://soundcloud.com/giahann201/ph-p-m-u-n-c-g-ost-maydays-ft' },
  { id: 1036282702, ten: 'MUỘN RỒI MÀ SAO CÒN | SƠN TÙNG M-TP | OFFICIAL AUDIO', ai: 'NTT Music', dai: 258243, link: 'https://soundcloud.com/nttentertainment/muon-roi-ma-sao-con-son-tung-m-tp-official-audio' },
  { id: 614063961, ten: 'Hồng Nhan Bạc Phận Piano Version', ai: 'Lân Ox Plus', dai: 724541, link: 'https://soundcloud.com/user-86677736-111866224/hong-nhan-bac-phan-piano-version' },
  { id: 2402152398, ten: 'Sao Mình Chưa Nắm Tay Nhau Drill-Tuann Tus', ai: 'Tuann Tus', dai: 1638375, link: 'https://soundcloud.com/t-tu-n-559824419/mixtape-prod-young_tachi-tuann' },
  { id: 474654519, ten: 'Hóa Ra Em Là Người Thứ Ba', ai: 'Yume Do', dai: 211143, link: 'https://soundcloud.com/user-727603225/h-a-ra-em-l-ng-i-th-ba' },
  { id: 767366533, ten: 'Lữ Khách Qua Thời Gian - Danh Quyết - 时间的过客 - 名决', ai: 'Huang', dai: 169436, link: 'https://soundcloud.com/nguyengocnhuynhxd/lu-khach-qua-thoi-gian-danh-quyet' },
  { id: 1165064794, ten: 'Duong Toi Cho Em Ve', ai: 'Carlie Tete', dai: 278720, link: 'https://soundcloud.com/khanh-zi/duong-toi-cho-em-ve' },
  { id: 510378399, ten: '♪ Một Triệu Khả Năng', ai: 'Ngục', dai: 270140, link: 'https://soundcloud.com/user-490047829/mot-trieu-kha-nang' },
  { id: 703305971, ten: 'Em Mỉm Cười Trông Thật Đẹp', ai: 'LeCuong', dai: 163400, link: 'https://soundcloud.com/lecuong-1/em-mim-cuoi-trong-that-dep' },
  { id: 74584533, ten: 'Inuyasha OST 3 25 - Futari No Kimochi', ai: 'Any-marzo3', dai: 159523, link: 'https://soundcloud.com/any-marzo3/inuyasha-ost-3-25-futari-no' },
  { id: 170167853, ten: 'Hazy Moon', ai: 'EvilGamers', dai: 255071, link: 'https://soundcloud.com/evilgamers/hazy-moon' },
  { id: 2191842263, ten: 'Thủy Chung (Lofi)', ai: 'Thương Võ', dai: 244121, link: 'https://soundcloud.com/thuongvo-scmusic/th-y-chung-lofi' },
];
