import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer, RoundedBox } from "@react-three/drei";
import * as THREE from "three";

const orange = "#ff7948";
const gold = "#f4c84b";
const cyan = "#76d2ef";

function MotionGroup({ children, motion, rotation = 0.055, lift = 0.025, ...props }) {
  const group = useRef(null);
  useFrame(({ clock }, delta) => {
    if (!group.current) return;
    const t = clock.elapsedTime;
    const rate = Math.min(1, delta * 2.4);
    group.current.rotation.y += ((motion ? Math.sin(t * 0.42) * rotation : 0) - group.current.rotation.y) * rate;
    group.current.position.y += ((motion ? Math.sin(t * 0.62) * lift : 0) - group.current.position.y) * rate;
  });
  return <group ref={group} {...props}>{children}</group>;
}

function Housing({
  size,
  position,
  rotation,
  color = "#17212d",
  radius = 0.06,
  metalness = 0.6,
  roughness = 0.28,
  clearcoat = 0.32,
  emissive = "#000000",
  emissiveIntensity = 0,
  ...props
}) {
  const bevel = Math.min(radius, Math.min(...size) * 0.44);
  return (
    <RoundedBox
      args={size}
      position={position}
      rotation={rotation}
      radius={bevel}
      smoothness={3}
      castShadow
      receiveShadow
      {...props}
    >
      <meshPhysicalMaterial
        color={color}
        metalness={metalness}
        roughness={roughness}
        clearcoat={clearcoat}
        clearcoatRoughness={0.2}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
      />
    </RoundedBox>
  );
}

function Rod({ from, to, radius = 0.035, color = "#7a8793" }) {
  const { length, center, quaternion } = React.useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const delta = end.clone().sub(start);
    return {
      length: delta.length(),
      center: start.clone().add(end).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
    };
  }, [from.join(), to.join()]);
  return (
    <mesh position={center} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[radius, radius, length, 12]} />
      <meshStandardMaterial color={color} metalness={0.78} roughness={0.23} />
    </mesh>
  );
}

function StudioReflections({ warm = gold }) {
  return (
    <Environment resolution={32} frames={1}>
      <Lightformer position={[0, 4, 1]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 3, 1]} intensity={2.2} color="#edf7ff" />
      <Lightformer position={[-4, 1, 2]} rotation={[0, Math.PI / 2, 0]} scale={[2, 4, 1]} intensity={2.5} color="#78cfff" />
      <Lightformer position={[4, 1, 1]} rotation={[0, -Math.PI / 2, 0]} scale={[1.7, 3, 1]} intensity={2.2} color={warm} />
    </Environment>
  );
}

function roundedRect(context, x, y, width, height, radius, fill, stroke) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  if (stroke) {
    context.strokeStyle = stroke;
    context.stroke();
  }
}

function createCanvasTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function readMonth(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month || "");
  if (match && Number(match[2]) >= 1 && Number(match[2]) <= 12) {
    return { year: Number(match[1]), month: Number(match[2]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function resolveMarkerDay(month, selectedDay) {
  if (selectedDay > 0) return selectedDay;
  const { year, month: monthNumber } = readMonth(month);
  const now = new Date();
  return now.getFullYear() === year && now.getMonth() + 1 === monthNumber ? now.getDate() : 0;
}

function createBookingTexture(month, selectedDay, eventCount) {
  const { year, month: monthNumber } = readMonth(month);
  const markerDay = resolveMarkerDay(month, selectedDay);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const monthLabel = new Intl.DateTimeFormat("th-TH", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));

  return createCanvasTexture(1024, 576, (ctx, width, height) => {
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, "#101d29");
    background.addColorStop(0.56, "#132432");
    background.addColorStop(1, "#0b141e");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(806, 64, 8, 806, 64, 420);
    glow.addColorStop(0, "#70c9ff30");
    glow.addColorStop(1, "#70c9ff00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.arc(42, 43, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 19px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#e8f0f5";
    ctx.fillText("PEPSPRODUCTION  /  LIVE SCHEDULE", 62, 50);
    ctx.textAlign = "right";
    ctx.font = '700 18px "Chakra Petch", sans-serif';
    ctx.fillStyle = gold;
    ctx.fillText(`${String(eventCount).padStart(2, "0")} PUBLISHED DATES`, 982, 49);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff25";
    ctx.fillRect(40, 77, 944, 2);

    ctx.font = '700 36px "Prompt", sans-serif';
    ctx.fillStyle = "#f3f7f9";
    ctx.fillText(monthLabel, 42, 137);
    ctx.font = '600 15px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#8fa6b8";
    ctx.fillText("เลือกวันที่สะดวก  ·  เวลาไทย", 44, 164);

    const gridX = 38;
    const gridY = 202;
    const cellWidth = 135.4;
    const cellHeight = 58.6;
    const weekdays = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
    ctx.font = '600 16px "Prompt", sans-serif';
    ctx.textAlign = "center";
    weekdays.forEach((label, column) => {
      ctx.fillStyle = column === 0 || column === 6 ? "#9fb4c1" : "#7790a0";
      ctx.fillText(label, gridX + column * cellWidth + cellWidth / 2, 191);
    });

    for (let index = 0; index < 42; index += 1) {
      const column = index % 7;
      const row = Math.floor(index / 7);
      const dateNumber = index - firstWeekday + 1;
      if (dateNumber < 1 || dateNumber > daysInMonth) continue;
      const x = gridX + column * cellWidth + 3;
      const y = gridY + row * cellHeight;
      const active = dateNumber === markerDay;
      const fill = active ? (selectedDay ? "#ff7948" : "#20475c") : "#ffffff0a";
      roundedRect(ctx, x, y, cellWidth - 7, cellHeight - 6, 11, fill, active ? "#ffc18c" : "#ffffff12");
      ctx.textAlign = "left";
      ctx.font = `${active ? 700 : 500} 20px "Prompt", sans-serif`;
      ctx.fillStyle = active ? "#fff7ed" : "#d7e1e7";
      ctx.fillText(String(dateNumber).padStart(2, "0"), x + 15, y + 31);
      if (active) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x + cellWidth - 26, y + 23, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff20";
    ctx.fillRect(40, 557, 944, 1);
    ctx.font = '600 13px "Chakra Petch", sans-serif';
    ctx.fillStyle = selectedDay ? "#ffc18c" : "#8ba0ae";
    ctx.fillText(selectedDay ? `SELECTED DAY  /  ${String(selectedDay).padStart(2, "0")}` : "PUBLIC SCHEDULE  /  ASIA-BANGKOK", 42, 568);
  });
}

function BookingDisplay({ month, day, eventCount }) {
  const texture = useMemo(() => createBookingTexture(month, day, eventCount), [month, day, eventCount]);
  useEffect(() => () => texture.dispose(), [texture]);
  const markerDay = resolveMarkerDay(month, day);
  const { year, month: monthNumber } = readMonth(month);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const markerIndex = markerDay > 0 ? firstWeekday + markerDay - 1 : -1;
  const column = markerIndex >= 0 ? markerIndex % 7 : 0;
  const row = markerIndex >= 0 ? Math.floor(markerIndex / 7) : 0;
  return (
    <group>
      <mesh position={[0, 0.095, 0.104]}>
        <planeGeometry args={[2.76, 1.552]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.095, 0.108]}>
        <planeGeometry args={[2.79, 1.57]} />
        <meshPhysicalMaterial color="#9ed8ec" metalness={0.12} roughness={0.13} clearcoat={1} clearcoatRoughness={0.06} transparent opacity={0.09} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {markerDay > 0 && (
        <mesh position={[-1.10 + column * 0.362, 0.205 - row * 0.158, 0.116]}>
          <torusGeometry args={[0.077, 0.008, 8, 32]} />
          <meshBasicMaterial color={day ? "#fff1d8" : cyan} toneMapped={false} />
        </mesh>
      )}
      <mesh position={[0.99, 0.48, 0.111]} rotation={[0, 0, -0.28]}>
        <planeGeometry args={[0.36, 1.05]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.035} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function BookingOrbit({ motion }) {
  const orbit = useRef(null);
  useFrame(({ clock }) => {
    if (orbit.current) orbit.current.rotation.z = motion ? clock.elapsedTime * 0.075 : 0;
  });
  return (
    <group position={[0, -0.01, -0.43]}>
      <mesh>
        <torusGeometry args={[1.68, 0.006, 5, 144]} />
        <meshBasicMaterial color="#75d2ef" transparent opacity={0.28} />
      </mesh>
      <group ref={orbit}>
        <mesh>
          <torusGeometry args={[1.59, 0.004, 5, 144]} />
          <meshBasicMaterial color={gold} transparent opacity={0.2} />
        </mesh>
        <mesh position={[1.59, 0, 0]}>
          <sphereGeometry args={[0.025, 12, 10]} />
          <meshBasicMaterial color={orange} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function BookingScene({ month = "", day = 0, eventCount = 0, motion }) {
  return (
    <MotionGroup motion={motion} position={[0, -0.01, 0]} rotation={0.04} lift={0.015}>
      <StudioReflections />
      <BookingOrbit motion={motion} />
      <group rotation={[0.2, -0.3, -0.018]}>
        {/* Machined stand with a visible hinge and two rear supports */}
        <Housing size={[1.82, 0.105, 0.68]} position={[0, -1.12, -0.32]} color="#202b38" radius={0.048} metalness={0.75} />
        <Housing size={[1.94, 0.035, 0.72]} position={[0, -1.18, -0.32]} color="#81cde8" radius={0.016} metalness={0.46} roughness={0.18} clearcoat={0.9} />
        <Rod from={[-0.36, -1.08, -0.48]} to={[-0.20, -0.78, -0.45]} radius={0.044} />
        <Rod from={[0.36, -1.08, -0.48]} to={[0.20, -0.78, -0.45]} radius={0.044} />
        <mesh position={[0, -0.82, -0.43]}>
          <cylinderGeometry args={[0.12, 0.12, 0.17, 28]} />
          <meshPhysicalMaterial color="#617989" metalness={0.82} roughness={0.2} clearcoat={0.8} />
        </mesh>

        {/* Bevelled calendar terminal body and layered screen stack */}
        <Housing size={[3.24, 2.05, 0.25]} position={[0, 0.08, -0.13]} color="#151d28" radius={0.14} metalness={0.78} roughness={0.23} clearcoat={0.58} />
        <Housing size={[3.18, 0.046, 0.12]} position={[0, -0.93, -0.105]} color={orange} radius={0.02} metalness={0.62} roughness={0.21} clearcoat={0.76} />
        <Housing size={[3.02, 1.83, 0.07]} position={[0, 0.095, 0.016]} color="#080e15" radius={0.095} metalness={0.36} roughness={0.16} clearcoat={0.9} />
        <Housing size={[2.86, 1.66, 0.028]} position={[0, 0.095, 0.067]} color="#0c1721" radius={0.08} metalness={0.18} roughness={0.19} clearcoat={0.86} />
        <BookingDisplay month={month} day={day} eventCount={eventCount} />

        {/* Hinges, control dial, connector ports, and machined fasteners */}
        {[-1, 1].map((side) => (
          <group key={`hinge-${side}`} position={[side * 1.62, -0.66, -0.20]}>
            <mesh>
              <cylinderGeometry args={[0.083, 0.083, 0.25, 24]} />
              <meshPhysicalMaterial color="#657987" metalness={0.85} roughness={0.22} clearcoat={0.86} />
            </mesh>
            <mesh position={[0, 0.11, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.065, 0.009, 8, 24]} />
              <meshPhysicalMaterial color="#b7c7d0" metalness={0.82} roughness={0.2} />
            </mesh>
          </group>
        ))}
        <group position={[1.49, -0.72, 0.08]}>
          <mesh>
            <cylinderGeometry args={[0.125, 0.145, 0.095, 28]} />
            <meshPhysicalMaterial color="#263846" metalness={0.82} roughness={0.2} clearcoat={0.9} />
          </mesh>
          <mesh position={[0, 0.058, 0]}>
            <torusGeometry args={[0.098, 0.012, 8, 28]} />
            <meshPhysicalMaterial color="#b2c3cb" metalness={0.86} roughness={0.17} clearcoat={1} />
          </mesh>
          <Housing size={[0.018, 0.016, 0.07]} position={[0.03, 0.064, -0.025]} color={orange} radius={0.006} emissive={orange} emissiveIntensity={0.2} />
        </group>
        {[-1, 1].map((side) => (
          <group key={`ports-${side}`} position={[side * 1.61, -0.39, 0.08]}>
            <Housing size={[0.08, 0.18, 0.12]} color="#090e13" radius={0.018} metalness={0.25} roughness={0.5} />
            <mesh position={[0, 0, 0.064]}>
              <circleGeometry args={[0.035, 16]} />
              <meshStandardMaterial color="#5e798b" metalness={0.75} roughness={0.22} />
            </mesh>
          </group>
        ))}
        {[[-1.48, 0.99], [1.48, 0.99], [-1.48, -0.78], [1.48, -0.78]].map(([x, y], index) => (
          <mesh key={`screw-${index}`} position={[x, y, 0.105]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.024, 0.012, 16]} />
            <meshPhysicalMaterial color="#b5c0c6" metalness={0.85} roughness={0.18} clearcoat={0.9} />
          </mesh>
        ))}
        <Housing size={[2.20, 0.025, 0.025]} position={[0, -0.91, 0.034]} color="#6b9eb5" radius={0.012} metalness={0.68} roughness={0.18} clearcoat={0.9} />
      </group>
    </MotionGroup>
  );
}

function createProgramTexture(jobType, hasDate) {
  const jobLabel = jobType ? jobType.toUpperCase() : "LIVE SPORT / EVENT";
  return createCanvasTexture(768, 432, (ctx, width, height) => {
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, "#07131d");
    background.addColorStop(0.52, "#102b37");
    background.addColorStop(1, "#08121b");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#0a131c";
    ctx.fillRect(0, 0, width, 54);
    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.arc(30, 28, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#f0f5f7";
    ctx.fillText("PROGRAM  /  MULTIVIEW", 48, 34);
    ctx.textAlign = "right";
    ctx.fillStyle = hasDate ? gold : "#94dfb4";
    ctx.fillText(hasDate ? "BRIEF WITH DATE" : "CREW ONLINE", 738, 34);
    ctx.textAlign = "left";

    const main = ctx.createLinearGradient(24, 65, 480, 339);
    main.addColorStop(0, "#1c4960");
    main.addColorStop(0.45, "#122d3e");
    main.addColorStop(1, "#0d1a24");
    roundedRect(ctx, 24, 68, 474, 278, 13, main, "#9fdced50");
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(26, 70, 470, 274, 11);
    ctx.clip();
    ctx.fillStyle = "#203d4b";
    ctx.fillRect(28, 200, 466, 145);
    ctx.fillStyle = "#16443e";
    ctx.fillRect(28, 226, 466, 122);
    ctx.strokeStyle = "#bce9dc76";
    ctx.lineWidth = 2;
    ctx.strokeRect(92, 238, 334, 94);
    ctx.beginPath();
    ctx.moveTo(259, 238);
    ctx.lineTo(259, 332);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(259, 285, 40, 35, 0, 0, Math.PI * 2);
    ctx.stroke();
    const light = ctx.createLinearGradient(26, 76, 496, 208);
    light.addColorStop(0, "#f6bf671e");
    light.addColorStop(0.55, "#ff79482b");
    light.addColorStop(1, "#79d7ef10");
    ctx.fillStyle = light;
    ctx.fillRect(28, 72, 466, 150);
    ctx.restore();
    ctx.font = '700 15px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#dcecf3";
    ctx.fillText("CAM 01  /  " + jobLabel.slice(0, 19), 40, 94);
    ctx.fillStyle = "#ff5b43";
    ctx.beginPath();
    ctx.arc(467, 90, 5, 0, Math.PI * 2);
    ctx.fill();

    const feeds = ["CAM 02", "CAM 03", "PROGRAM"];
    feeds.forEach((feed, index) => {
      const y = 68 + index * 91;
      const swatch = ctx.createLinearGradient(525, y, 740, y + 76);
      swatch.addColorStop(0, index === 2 ? "#573e35" : "#16414e");
      swatch.addColorStop(1, index === 2 ? "#143144" : "#101c2b");
      roundedRect(ctx, 520, y, 224, 78, 10, swatch, "#d2e6ee28");
      ctx.fillStyle = index === 2 ? orange : cyan;
      ctx.fillRect(534, y + 13, 4, 48);
      ctx.fillStyle = "#e8f1f5";
      ctx.font = '700 13px "Chakra Petch", sans-serif';
      ctx.fillText(feed, 550, y + 31);
      ctx.fillStyle = "#85a5b3";
      ctx.font = '500 10px "Chakra Petch", sans-serif';
      ctx.fillText(index === 2 ? "ON AIR" : "STANDBY", 550, y + 50);
    });

    ctx.fillStyle = "#07111a";
    ctx.fillRect(24, 362, 720, 43);
    ctx.font = '600 12px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#8ba7b4";
    ctx.fillText("PROGRAM AUDIO", 36, 388);
    for (let i = 0; i < 29; i += 1) {
      const barHeight = 7 + ((i * 11) % 24);
      ctx.fillStyle = i > 24 ? orange : i > 18 ? gold : "#6bc5d8";
      ctx.fillRect(151 + i * 17, 390 - barHeight, 9, barHeight);
    }
    ctx.textAlign = "right";
    ctx.font = '700 12px "Chakra Petch", sans-serif';
    ctx.fillStyle = "#94dfb4";
    ctx.fillText("PEPS / LIVE", 736, 388);
  });
}

function FocusRing({ motion }) {
  const ref = useRef(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = motion ? clock.elapsedTime * 0.45 : 0;
  });
  return (
    <group ref={ref}>
      <mesh position={[0, -0.12, 0.503]}>
        <torusGeometry args={[0.166, 0.016, 8, 40]} />
        <meshPhysicalMaterial color={orange} metalness={0.55} roughness={0.18} clearcoat={0.95} emissive={orange} emissiveIntensity={0.13} />
      </mesh>
      <mesh position={[0.164, -0.12, 0.503]}>
        <sphereGeometry args={[0.022, 12, 10]} />
        <meshBasicMaterial color="#fff3d8" toneMapped={false} />
      </mesh>
    </group>
  );
}

function BroadcastCamera({ statusColor, motion }) {
  return (
    <group position={[-1.14, 0.16, -0.42]} rotation={[0.02, 0.08, 0]}>
      <Housing size={[0.74, 0.49, 0.54]} position={[0, 0, 0]} color="#202a35" radius={0.095} metalness={0.76} roughness={0.22} clearcoat={0.62} />
      <Housing size={[0.34, 0.15, 0.22]} position={[0.04, 0.30, -0.07]} color="#384959" radius={0.045} metalness={0.78} roughness={0.22} />
      <Housing size={[0.06, 0.26, 0.30]} position={[-0.40, -0.04, -0.04]} color="#101923" radius={0.025} metalness={0.48} roughness={0.34} />
      <mesh position={[0, -0.12, 0.30]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.19, 0.16, 0.38, 32]} />
        <meshPhysicalMaterial color="#111922" metalness={0.88} roughness={0.18} clearcoat={0.92} />
      </mesh>
      {[0.22, 0.39, 0.48].map((z, index) => (
        <mesh key={z} position={[0, -0.12, z]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[index === 2 ? 0.162 : 0.17, index === 1 ? 0.018 : 0.012, 10, 32]} />
          <meshPhysicalMaterial color={index === 1 ? orange : "#8698a7"} metalness={0.82} roughness={0.19} clearcoat={0.9} />
        </mesh>
      ))}
      <mesh position={[0, -0.12, 0.493]}>
        <circleGeometry args={[0.146, 32]} />
        <meshPhysicalMaterial color="#19394a" metalness={0.48} roughness={0.08} clearcoat={1} clearcoatRoughness={0.04} />
      </mesh>
      <FocusRing motion={motion} />
      <mesh position={[0.225, 0.17, 0.277]}>
        <sphereGeometry args={[0.035, 16, 12]} />
        <meshBasicMaterial color={statusColor} toneMapped={false} />
      </mesh>
      <Housing size={[0.18, 0.05, 0.08]} position={[0, -0.29, -0.02]} color="#62798a" radius={0.018} metalness={0.8} roughness={0.22} />
    </group>
  );
}

function ProgramMonitor({ statusColor, jobType, hasDate }) {
  const texture = useMemo(() => createProgramTexture(jobType, hasDate), [jobType, hasDate]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group position={[0.55, 0.17, -0.40]} rotation={[-0.06, -0.04, -0.025]}>
      <Housing size={[1.58, 1.07, 0.19]} position={[0, 0, 0]} color="#17212b" radius={0.12} metalness={0.79} roughness={0.2} clearcoat={0.82} />
      <Housing size={[1.47, 0.96, 0.055]} position={[0, 0, 0.119]} color="#080f17" radius={0.075} metalness={0.34} roughness={0.14} clearcoat={0.94} />
      <mesh position={[0, 0.015, 0.15]}>
        <planeGeometry args={[1.34, 0.755]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.015, 0.154]}>
        <planeGeometry args={[1.36, 0.775]} />
        <meshPhysicalMaterial color="#a7ddef" metalness={0.1} roughness={0.1} clearcoat={1} clearcoatRoughness={0.04} transparent opacity={0.085} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <Housing size={[1.40, 0.035, 0.04]} position={[0, -0.49, 0.12]} color={orange} radius={0.014} metalness={0.6} roughness={0.2} emissive={orange} emissiveIntensity={0.06} />
      {[-1, 1].map((side) => (
        <mesh key={`screen-screw-${side}`} position={[side * 0.675, 0.42, 0.15]}>
          <cylinderGeometry args={[0.018, 0.018, 0.012, 12]} />
          <meshPhysicalMaterial color="#adbdc6" metalness={0.9} roughness={0.16} />
        </mesh>
      ))}
      <Rod from={[-0.06, -0.53, -0.43]} to={[-0.06, -0.65, -0.38]} radius={0.046} />
      <Housing size={[0.68, 0.055, 0.28]} position={[-0.06, -0.655, -0.39]} color="#314554" radius={0.028} metalness={0.76} roughness={0.22} />
      <mesh position={[0.62, -0.13, 0.161]}>
        <sphereGeometry args={[0.021, 12, 10]} />
        <meshBasicMaterial color={statusColor} toneMapped={false} />
      </mesh>
    </group>
  );
}

function AudioMeters({ motion, hasDate }) {
  const bars = useRef([]);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    bars.current.forEach((bar, index) => {
      if (!bar) return;
      const idle = 0.10 + ((index * 13) % 5) * 0.018;
      const live = 0.035 + Math.abs(Math.sin(time * (1.7 + index * 0.1) + index * 1.3)) * 0.16;
      const height = motion ? live : idle;
      bar.scale.y = height;
      bar.position.y = -0.415 + height / 2;
    });
  });
  return (
    <group>
      {Array.from({ length: 8 }, (_, index) => (
        <mesh
          key={`audio-meter-${index}`}
          ref={(element) => { bars.current[index] = element; }}
          position={[0.39 + index * 0.062, -0.36, 0.43]}
        >
          <boxGeometry args={[0.032, 1, 0.022]} />
          <meshBasicMaterial
            color={index > 5 ? (hasDate ? gold : orange) : index > 3 ? gold : "#79dfb1"}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function SignalCable() {
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.48, -0.08, -0.70),
    new THREE.Vector3(-1.69, -0.27, -0.58),
    new THREE.Vector3(-1.67, -0.42, -0.20),
    new THREE.Vector3(-1.58, -0.48, 0.36),
  ]), []);
  return (
    <mesh>
      <tubeGeometry args={[curve, 32, 0.018, 8, false]} />
      <meshPhysicalMaterial color="#060a0e" metalness={0.22} roughness={0.58} clearcoat={0.2} />
    </mesh>
  );
}

export function ContactScene({ jobType = "", hasDate = false, motion }) {
  const statusColor = jobType ? gold : "#8be2b1";
  const activeButton = jobType ? 1 : 0;
  return (
    <MotionGroup motion={motion} position={[0, -0.02, 0]} rotation={0.052} lift={0.018}>
      <StudioReflections warm={orange} />
      <group rotation={[0.20, -0.20, 0.008]}>
        {/* Rubber isolators and deep cast-aluminium switcher chassis */}
        {[[-1.36, -0.93], [1.36, -0.93], [-1.36, 0.44], [1.36, 0.44]].map(([x, z], index) => (
          <Housing key={`foot-${index}`} size={[0.34, 0.095, 0.28]} position={[x, -0.70, z]} color="#090f15" radius={0.045} metalness={0.2} roughness={0.62} clearcoat={0.1} />
        ))}
        <Housing size={[3.48, 0.20, 1.56]} position={[0, -0.59, -0.22]} color="#19232e" radius={0.13} metalness={0.8} roughness={0.22} clearcoat={0.7} />
        <Housing size={[3.39, 0.055, 1.48]} position={[0, -0.708, -0.22]} color="#314352" radius={0.035} metalness={0.84} roughness={0.2} clearcoat={0.8} />
        <Housing size={[3.10, 0.04, 1.20]} position={[0, -0.472, -0.22]} color="#0c141d" radius={0.08} metalness={0.66} roughness={0.28} clearcoat={0.58} />
        <Housing size={[3.28, 0.045, 0.035]} position={[0, -0.59, 0.572]} color={orange} radius={0.015} metalness={0.62} roughness={0.19} clearcoat={0.84} emissive={orange} emissiveIntensity={0.045} />

        {/* Camera is mechanically mounted to the deck; monitor sits on a metal yoke */}
        <Rod from={[-1.14, -0.47, -0.45]} to={[-1.14, -0.12, -0.45]} radius={0.042} />
        <Housing size={[0.42, 0.065, 0.32]} position={[-1.14, -0.14, -0.43]} color="#465c6b" radius={0.025} metalness={0.8} roughness={0.21} />
        <SignalCable />
        <BroadcastCamera statusColor={statusColor} motion={motion} />
        <ProgramMonitor statusColor={statusColor} jobType={jobType} hasDate={hasDate} />

        {/* Tactile illuminated source keys with raised caps and recessed wells */}
        {Array.from({ length: 10 }, (_, index) => {
          const column = index % 5;
          const row = Math.floor(index / 5);
          const x = -1.25 + column * 0.40;
          const z = 0.22 - row * 0.38;
          const active = index === activeButton || (hasDate && index === 6);
          const color = active ? (index === activeButton ? orange : gold) : index % 3 === 0 ? "#a7d8e5" : "#475b6a";
          return (
            <group key={`key-${index}`} position={[x, -0.365, z]}>
              <Housing size={[0.275, 0.105, 0.245]} position={[0, 0.012, 0]} color="#111922" radius={0.04} metalness={0.5} roughness={0.26} clearcoat={0.62} />
              <Housing size={[0.225, 0.073, 0.195]} position={[0, 0.071, 0]} color={color} radius={0.035} metalness={active ? 0.42 : 0.3} roughness={active ? 0.2 : 0.28} clearcoat={0.9} emissive={active ? color : "#000000"} emissiveIntensity={active ? 0.12 : 0} />
              <Housing size={[0.08, 0.012, 0.012]} position={[0, 0.114, 0.014]} color={active ? "#fff3d8" : "#d5e0e6"} radius={0.005} metalness={0.12} roughness={0.4} clearcoat={0.3} />
            </group>
          );
        })}
        <AudioMeters motion={motion} hasDate={hasDate} />

        {/* Machined faders and a knurled program encoder */}
        {[0.91, 1.14].map((x, index) => (
          <group key={`fader-${index}`} position={[x, -0.431, -0.05]}>
            <Housing size={[0.042, 0.025, 0.56]} position={[0, 0, 0]} color="#060b11" radius={0.018} metalness={0.62} roughness={0.3} />
            <Housing size={[0.16, 0.088, 0.13]} position={[0, 0.068, index === 0 ? -0.10 : 0.12]} color="#bcc7cf" radius={0.026} metalness={0.86} roughness={0.18} clearcoat={0.94} />
            <Housing size={[0.06, 0.016, 0.025]} position={[0, 0.118, index === 0 ? -0.10 : 0.12]} color={index === 0 ? orange : "#e7eff4"} radius={0.007} metalness={0.4} roughness={0.19} />
          </group>
        ))}
        <group position={[1.42, -0.37, 0.22]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.18, 0.21, 0.09, 32]} />
            <meshPhysicalMaterial color="#283946" metalness={0.86} roughness={0.19} clearcoat={0.95} />
          </mesh>
          <mesh position={[0, 0.082, 0]}>
            <torusGeometry args={[0.145, 0.014, 10, 40]} />
            <meshPhysicalMaterial color="#a4b6c2" metalness={0.9} roughness={0.15} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.083, 0]}>
            <cylinderGeometry args={[0.125, 0.14, 0.035, 32]} />
            <meshPhysicalMaterial color="#536b7b" metalness={0.84} roughness={0.19} clearcoat={0.95} />
          </mesh>
          <Housing size={[0.018, 0.014, 0.055]} position={[0.035, 0.108, -0.035]} color={orange} radius={0.006} metalness={0.4} emissive={orange} emissiveIntensity={0.16} />
        </group>

        {/* Vented side cheek, signal sockets, and individual tally lamps */}
        {Array.from({ length: 5 }, (_, index) => (
          <Housing key={`vent-${index}`} size={[0.18, 0.014, 0.018]} position={[-1.46, -0.49, -0.30 + index * 0.09]} color="#070d13" radius={0.007} metalness={0.24} roughness={0.44} />
        ))}
        <Housing size={[0.18, 0.08, 0.09]} position={[-1.62, -0.49, 0.46]} color="#101b25" radius={0.025} metalness={0.56} roughness={0.3} />
        {[0, 1, 2, 3, 4].map((index) => (
          <mesh key={`front-led-${index}`} position={[-0.94 + index * 0.18, -0.574, 0.596]}>
            <sphereGeometry args={[0.022, 12, 10]} />
            <meshBasicMaterial color={index === activeButton ? orange : index === 3 && hasDate ? gold : cyan} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </MotionGroup>
  );
}
