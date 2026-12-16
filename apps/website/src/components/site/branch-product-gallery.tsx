"use client";

import Image from "next/image";
import { useState, type MouseEvent } from "react";
import { EquipmentImagePlaceholder } from "./equipment-image-placeholder";
import { useT } from "./messages-provider";

type GalleryImage = { url: string; alt: string };

// Ảnh sản phẩm EV: ảnh lớn trong khung vuông nền nhạt, hàng ảnh nhỏ bên dưới (ảnh bìa + "Ảnh trượt thêm" của thiết bị) để đổi ảnh lớn.
// Máy tính: rê chuột trên ảnh lớn thì phóng to quanh vị trí con trỏ (CSS đọc --zoom-x/--zoom-y), rời ra trở lại bình thường.
export function BranchProductGallery({ images }: { images: GalleryImage[] }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const current = images[Math.min(index, images.length - 1)];
  const zoom = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--zoom-x", `${((event.clientX - box.left) / box.width) * 100}%`);
    event.currentTarget.style.setProperty("--zoom-y", `${((event.clientY - box.top) / box.height) * 100}%`);
  };
  return <div className="ev-gallery">
    <div className="ev-gallery__stage" data-zoomable={current ? "true" : undefined} onMouseMove={current ? zoom : undefined}>{current ? <Image alt={current.alt} className="ev-gallery__image" height={900} key={current.url} preload={index === 0} fetchPriority={(index === 0) ? "high" : undefined} sizes="(min-width: 1024px) 45vw, 100vw" src={current.url} width={900} /> : <EquipmentImagePlaceholder label={t("common.noImage")} size={48} />}</div>
    {images.length > 1 ? <ul aria-label={t("evProducts.gallery")} className="ev-gallery__thumbs">{images.map((image, i) => <li key={image.url}>
      <button aria-current={i === index} aria-label={t("evProducts.showImage", { index: i + 1 })} className="ev-gallery__thumb" onClick={() => setIndex(i)} type="button"><Image alt="" className="ev-gallery__thumb-image" height={160} sizes="96px" src={image.url} width={160} /></button>
    </li>)}</ul> : null}
  </div>;
}
