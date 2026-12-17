import type { ReactNode } from "react";

import type { BlockLibraryItem } from "../ui/block-library";
import { Frame, media, text } from "../ui/layout-picker";
import { contentTemplates } from "./templates";

// Thành phần chèn vào bài viết, mở bằng nút "Thêm thành phần" của trình soạn: cùng hộp thoại (BlockLibrary) với màn Trang
// nên người soạn thấy một cách thêm nội dung ở mọi nơi. Mẫu bài là bộ khung cả bài; nhóm sau chèn một thành phần tại con trỏ.
// Thông báo (thành công, lỗi…) là phần cố định của giao diện (thông báo nổi), không phải thành phần người soạn chèn vào bài.

export const contentLibraryGroups = ["Mẫu bài", "Văn bản & hình ảnh"] as const;

export type ContentLibraryValue = `template:${string}` | "image" | "banner" | "video" | "table" | "quote" | "divider";

export function contentLibraryItems(showTemplates: boolean): BlockLibraryItem<ContentLibraryValue>[] {
  return [
    ...(showTemplates ? contentTemplates.map((template) => ({ value: `template:${template.id}` as const, label: template.label, description: template.description, group: "Mẫu bài" })) : []),
    { value: "image", label: "Hình ảnh", description: "Tải ảnh lên Thư viện; chỉnh độ rộng, chữ bao quanh và chú thích.", group: "Văn bản & hình ảnh" },
    { value: "banner", label: "Khối ảnh nền", description: "Tiêu đề và đoạn văn đè lên ảnh; chỉnh lớp phủ, độ đậm và chiều cao.", group: "Văn bản & hình ảnh" },
    { value: "video", label: "Video YouTube", description: "Dán link YouTube; khung 16:9, có chú thích.", group: "Văn bản & hình ảnh" },
    { value: "table", label: "Bảng", description: "Bảng 3×3 có hàng tiêu đề; thêm hoặc bớt hàng, cột sau.", group: "Văn bản & hình ảnh" },
    { value: "quote", label: "Trích dẫn", description: "Lời khách hàng hoặc câu trích từ nguồn khác.", group: "Văn bản & hình ảnh" },
    { value: "divider", label: "Đường kẻ ngang", description: "Ngăn hai phần nội dung.", group: "Văn bản & hình ảnh" },
  ];
}

// Hình minh họa (khung 120×72 như thư viện thành phần của màn Trang).
const bar = (x: number, y: number, width: number, height = 3, opacity = 0.5) => <rect fill={text} height={height} opacity={opacity} rx={height / 2} width={width} x={x} y={y} />;
const lines = (x: number, y: number, widths: number[]) => widths.map((width, index) => <g key={index}>{bar(x, y + index * 6, width)}</g>);
const heading = (x: number, y: number, width: number) => bar(x, y, width, 4.5, 0.9);
const photo = (x: number, y: number, width: number, height: number) => <g><rect fill={media} fillOpacity=".16" height={height} rx="3" stroke="var(--cms-border-strong)" width={width} x={x} y={y} /><path d={`M${x + 3} ${y + height - 3}l${width * 0.3} ${-height * 0.5} ${width * 0.2} ${height * 0.3} ${width * 0.15} ${-height * 0.15} ${width * 0.3} ${height * 0.35}z`} fill={media} opacity=".5" /></g>;

export const contentLibraryThumbnails: Record<string, ReactNode> = {
  "template:guide": <Frame>{heading(12, 9, 44)}{lines(12, 18, [70])}{[0, 1, 2].map((index) => <g key={index}><circle cx="16" cy={31 + index * 12} fill={media} opacity=".55" r="3.5" />{bar(24, 29.5 + index * 12, 50, 3, 0.75)}{bar(24, 35 + index * 12, 36)}</g>)}{photo(82, 26, 28, 22)}</Frame>,
  "template:news": <Frame>{bar(12, 9, 96, 3.5, 0.75)}{bar(12, 15, 70, 3.5, 0.75)}{heading(12, 26, 40)}{lines(12, 35, [96, 90, 60])}{heading(12, 55, 34)}{bar(12, 63, 80)}</Frame>,
  "template:case-study": <Frame>{lines(12, 9, [70])}{heading(12, 17, 42)}<rect height="22" rx="2" stroke="var(--cms-border-strong)" width="58" x="12" y="27" /><path d="M12 34.5h58M12 41.5h58M31.5 27v22M51 27v22" stroke="var(--cms-border-strong)" /><text fill={media} fontSize="16" x="78" y="42">“</text>{bar(86, 33, 22)}{bar(86, 39, 18)}{bar(12, 57, 90)}</Frame>,
  "template:promotion": <Frame><rect fill={media} fillOpacity=".14" height="20" rx="4" stroke={media} strokeOpacity=".45" width="96" x="12" y="8" />{bar(18, 14, 46, 4.5, 0.9)}{bar(18, 21, 30)}{heading(12, 34, 34)}{[0, 1, 2].map((index) => <g key={index}><circle cx="15" cy={44 + index * 7} fill={text} opacity=".45" r="1.6" />{bar(20, 42.5 + index * 7, 52)}</g>)}</Frame>,
  "template:announcement": <Frame>{bar(12, 9, 18, 3.5, 0.9)}{bar(33, 9, 60, 3.5, 0.6)}{heading(12, 20, 44)}{lines(12, 29, [96, 84])}{heading(12, 43, 38)}{[0, 1].map((index) => <g key={index}><circle cx="15" cy={53 + index * 7} fill={text} opacity=".45" r="1.6" />{bar(20, 51.5 + index * 7, 60)}</g>)}</Frame>,
  image: <Frame>{lines(12, 8, [96])}<rect fill={media} fillOpacity=".16" height="34" rx="3" stroke="var(--cms-border-strong)" width="64" x="28" y="16" /><circle cx="78" cy="25" fill={media} opacity=".45" r="4" /><path d="M31 47l17-17 12 12 8-7 21 12z" fill={media} opacity=".5" />{bar(40, 56, 40, 2.5)}{lines(12, 63, [96])}</Frame>,
  banner: <Frame><rect fill={text} height="44" opacity=".8" rx="4" width="96" x="12" y="14" /><rect fill="#fff" height="5" rx="2" width="44" x="38" y="28" /><rect fill="#fff" height="3" opacity=".7" rx="1.5" width="58" x="31" y="38" /><rect fill="#fff" height="3" opacity=".7" rx="1.5" width="38" x="41" y="44" /></Frame>,
  video: <Frame><rect fill={text} height="44" opacity=".85" rx="4" width="78" x="21" y="9" /><rect fill="#e62117" height="14" rx="4" width="20" x="50" y="24" /><path d="M57.5 27.5v7l6-3.5z" fill="#fff" />{bar(42, 60, 36)}</Frame>,
  table: <Frame><rect height="46" rx="3" stroke="var(--cms-border-strong)" width="92" x="14" y="13" /><rect fill={text} height="12" opacity=".18" width="91" x="14.5" y="13.5" /><path d="M14 25h92M14 36.5h92M14 47.5h92M44.5 13v46M75.5 13v46" stroke="var(--cms-border-strong)" />{[0, 1, 2].map((index) => <g key={index}>{bar(19 + index * 31, 17.5, 18, 3, 0.85)}</g>)}</Frame>,
  quote: <Frame>{lines(12, 9, [96, 70])}<rect fill={text} fillOpacity=".08" height="26" rx="3" width="96" x="12" y="25" /><text fill={media} fontSize="18" x="16" y="42">“</text>{bar(28, 31, 70, 3, 0.6)}{bar(28, 37, 60, 3, 0.6)}{bar(28, 43, 30, 3, 0.45)}{lines(12, 58, [90])}</Frame>,
  divider: <Frame>{lines(12, 10, [96, 86, 60])}<path d="M12 36h96" stroke={text} strokeOpacity=".6" strokeWidth="1.5" />{lines(12, 46, [96, 80, 50])}</Frame>,
};
