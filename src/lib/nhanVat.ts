/** Nhân vật trong phòng học: con vật, màu lông và đồ đang mặc. Mọi món đều mở sẵn, không phải cày. */
type Mau = readonly [number, number, number];

export const LOAI = { vit: 'Vịt', meo: 'Mèo', gau: 'Gấu', raica: 'Rái cá', tho: 'Thỏ', cao: 'Cáo' } as const;
export const LONG = { vang: ['Vàng', [255, 226, 140]], cam: ['Cam', [246, 150, 82]], trang: ['Trắng', [255, 250, 240]], nau: ['Nâu', [196, 146, 104]], xam: ['Xám', [158, 176, 200]], hong: ['Hồng', [255, 190, 186]] } as const satisfies Record<string, readonly [string, Mau]>;
export const MU = { khong: 'Để trần', ngu: 'Mũ ngủ', len: 'Mũ len', la: 'Nón lá', tai: 'Tai nghe', noi: 'Mũ nồi', no: 'Nơ cài', hoa: 'Vòng hoa', quyt: 'Quả quýt' } as const;
export const VAI = { cham: ['Chàm', [78, 104, 190]], do: ['Đỏ', [205, 84, 66]], reu: ['Rêu', [104, 150, 104]], mo: ['Mơ', [255, 190, 120]], tim: ['Tím', [160, 122, 196]], kem: ['Kem', [250, 236, 212]] } as const satisfies Record<string, readonly [string, Mau]>;
export const KINH = { khong: 'Không đeo', tron: 'Kính tròn', vuong: 'Kính vuông', ram: 'Kính râm' } as const;
export const CO = { khong: 'Để trống', khan: 'Khăn len', nocol: 'Nơ cổ', trang: 'Dây trăng' } as const;
export const AO = { khong: 'Không áo', len: 'Áo len', mua: 'Áo mưa', yem: 'Quần yếm' } as const;

export interface NhanVat {
  loai: keyof typeof LOAI;
  long: keyof typeof LONG;
  doi: keyof typeof MU;
  /** màu mũ, nơ và khăn */
  vai: keyof typeof VAI;
  kinh: keyof typeof KINH;
  co: keyof typeof CO;
  ao: keyof typeof AO;
  /** màu áo */
  mau: keyof typeof VAI;
}

/** Đúng thứ tự gửi lên máy chủ. */
const O = [['loai', LOAI], ['long', LONG], ['doi', MU], ['vai', VAI], ['kinh', KINH], ['co', CO], ['ao', AO], ['mau', VAI]] as const;
export const ghiNhanVat = (n: NhanVat): string => O.map(([k]) => n[k]).join(',');

const MAC_DINH: NhanVat = { loai: 'vit', long: 'vang', doi: 'khong', vai: 'mo', kinh: 'khong', co: 'khong', ao: 'khong', mau: 'cham' };

/** Đọc bộ đồ từ máy chủ; từ lạ (bản mới hơn thêm món) thì món đó về mặc định. */
export function docNhanVat(v: unknown): NhanVat | null {
  if (typeof v !== 'string') return null;
  const p = v.split(',');
  if (p.length !== O.length) return null;
  const n: Record<string, string> = { ...MAC_DINH };
  O.forEach(([k, bang], i) => {
    if (Object.hasOwn(bang, p[i]!)) n[k] = p[i]!;
  });
  return n as unknown as NhanVat;
}

/** Bốn con và năm màu có từ đầu: danh sách này giữ nguyên, thêm con mới vào đây là người chưa chọn bỗng bị đổi nhân vật. */
const LOAI_SAN = ['vit', 'meo', 'gau', 'raica'] as const;
const LONG_SAN = ['vang', 'trang', 'nau', 'xam', 'hong'] as const;

/** Người chưa chọn gì (hoặc dùng bản cũ): một con vật để trần, luôn giống nhau với cùng một người. */
export function nhanVatSan(id: string): NhanVat {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { ...MAC_DINH, loai: LOAI_SAN[h % 4]!, long: LONG_SAN[(h >>> 5) % 5]! };
}

/** Đổi con vật: chọn cáo thì khoác luôn lông cam, rời cáo thì trả lại màu lông trước đó; ai tự chọn màu khác vẫn giữ màu đó. */
export function doiLoai(n: NhanVat, loai: NhanVat['loai'], longTruoc: NhanVat['long']): NhanVat {
  return { ...n, loai, long: loai === 'cao' ? 'cam' : n.loai === 'cao' && n.long === 'cam' ? longTruoc : n.long };
}

/** Một chạm ra cả bộ: giữ con vật, áo và khăn không trùng màu, mũ luôn khác lần trước. */
export function ngauNhien(cu: NhanVat, so: () => number = Math.random): NhanVat {
  const lay = <K extends string>(o: Record<K, unknown>, bo?: string): K => {
    const ds = (Object.keys(o) as K[]).filter((k) => k !== bo);
    return ds[Math.min(ds.length - 1, Math.floor(so() * ds.length))]!;
  };
  const co = <K extends string>(o: Record<K, unknown>, p: number): K => (so() < p ? lay(o, 'khong') : ('khong' as K));
  const vai = lay(VAI);
  const mu = Object.fromEntries(Object.entries(MU).filter(([k]) => k !== cu.doi && k !== 'khong')) as Record<NhanVat['doi'], string>;
  return { ...cu, long: lay(LONG), doi: cu.doi !== 'khong' && so() > 0.85 ? 'khong' : lay(mu), vai, kinh: co(KINH, 0.45), co: co(CO, 0.7), ao: co(AO, 0.75), mau: lay(VAI, vai) };
}
