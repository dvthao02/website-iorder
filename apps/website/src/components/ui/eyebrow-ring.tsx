"use client";

import { useEffect, useRef } from "react";

// Một vòng đốm sáng chạy quanh viền nhãn (eyebrow) hết 3 giây, tốc độ đều theo chiều dài viền.
const lapMilliseconds = 3000;
// Số đoạn thẳng xấp xỉ mỗi nửa vòng tròn ở hai đầu nhãn (đốm sáng mờ 40px nên 12 đoạn đã trơn).
const arcSegments = 12;
// Đốm sáng 40×40, tâm nằm trên đường viền.
const dotHalf = 20;

type Point = { x: number; y: number };

// Đường đi của tâm đốm: hình viên thuốc lùi vào 1px so với khung vòng viền (giống inset(1px round 999px) trước đây),
// bắt đầu ở đầu trái cạnh trên, đi theo chiều kim đồng hồ.
function stadiumPoints(width: number, height: number): Point[] {
  const radius = Math.max((height - 2) / 2, 0);
  const left = 1 + radius;
  const right = Math.max(width - 1 - radius, left);
  const top = 1;
  const bottom = height - 1;
  const centerY = 1 + radius;
  const points: Point[] = [{ x: left, y: top }, { x: right, y: top }];
  for (let step = 1; step <= arcSegments; step += 1) {
    const angle = -Math.PI / 2 + (Math.PI * step) / arcSegments;
    points.push({ x: right + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) });
  }
  points.push({ x: left, y: bottom });
  for (let step = 1; step <= arcSegments; step += 1) {
    const angle = Math.PI / 2 + (Math.PI * step) / arcSegments;
    points.push({ x: left + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) });
  }
  return points;
}

// Khung hình cho Web Animations: chỉ đổi transform nên trình duyệt chạy hẳn trên GPU, không phải vẽ lại nhãn mỗi khung hình
// (offset-distance trước đây buộc vẽ lại ở luồng chính, 7 nhãn đã chiếm phần lớn CPU của điện thoại khi trang đứng yên).
function runKeyframes(width: number, height: number): Keyframe[] {
  const points = stadiumPoints(width, height);
  const lengths = points.map((point, index) => (index === 0 ? 0 : Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y)));
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  let travelled = 0;
  return points.map((point, index) => {
    travelled += lengths[index];
    return { offset: travelled / total, transform: `translate(${(point.x - dotHalf).toFixed(2)}px, ${(point.y - dotHalf).toFixed(2)}px)` };
  });
}

export function EyebrowRing() {
  const ring = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const frame = ring.current;
    const spark = dot.current;
    if (!frame || !spark || typeof spark.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let animation: Animation | null = null;
    let size = "";
    const start = () => {
      const width = frame.offsetWidth;
      const height = frame.offsetHeight;
      const next = `${width}x${height}`;
      if (next === size) return;
      size = next;
      // Nhãn bị ẩn (display: none, cỡ 0): dừng hẳn, vì hoạt ảnh trên phần tử không hiển thị không chạy được trên GPU mà bắt luồng chính tính mỗi khung hình.
      if (!width || !height) { animation?.cancel(); animation = null; delete spark.dataset.running; return; }
      // Nhãn đổi cỡ (font tải xong, xoay màn hình): dựng lại đường đi, giữ đúng vị trí trong vòng để đốm không giật về đầu.
      const elapsed = animation?.currentTime;
      animation?.cancel();
      animation = spark.animate(runKeyframes(width, height), { duration: lapMilliseconds, iterations: Infinity, easing: "linear" });
      if (typeof elapsed === "number") animation.currentTime = elapsed % lapMilliseconds;
      spark.dataset.running = "";
    };
    start();
    const observer = new ResizeObserver(start);
    observer.observe(frame);
    return () => { observer.disconnect(); animation?.cancel(); };
  }, []);
  return <span aria-hidden="true" className="eyebrow-line__ring" ref={ring}><span className="eyebrow-line__dot" ref={dot} /></span>;
}
