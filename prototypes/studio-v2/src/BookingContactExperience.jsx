import React, { lazy, Suspense, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Canvas, useThree } from "@react-three/fiber";
import { Icon, SceneBoundary, useVisibility } from "./runtime";
import "./booking-contact.css";

const BookingScene = lazy(() =>
  import("./BookingContactScenes").then((module) => ({ default: module.BookingScene })),
);
const ContactScene = lazy(() =>
  import("./BookingContactScenes").then((module) => ({ default: module.ContactScene })),
);

const EMPTY_SNAPSHOT = Object.freeze({
  calendar: Object.freeze({ month: "", selectedDate: "", source: "site", eventCount: 0 }),
  inquiry: Object.freeze({ date: "", jobType: "" }),
});
const subscribe = (listener) => window.PepsBookingState?.subscribe(listener) ?? (() => {});
const getSnapshot = () => window.PepsBookingState?.getSnapshot() ?? EMPTY_SNAPSHOT;

function useBookingSnapshot() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function FitCamera({ width, height, padding = 1.22 }) {
  const { camera, size } = useThree();
  React.useEffect(() => {
    const aspect = Math.max(0.5, size.width / Math.max(1, size.height));
    const verticalFov = camera.fov * Math.PI / 180;
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
    const distance = Math.max(
      height / (2 * Math.tan(verticalFov / 2)),
      width / (2 * Math.tan(horizontalFov / 2)),
    ) * padding;
    camera.position.set(0, 0, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, height, padding, size.height, size.width, width]);
  return null;
}

function BookingVisual({ motion, snapshot }) {
  const { ref, entered, mounted, visible } = useVisibility("220px", { unloadDelay: 900 });
  const running = motion && visible;
  const day = snapshot.calendar.selectedDate ? Number(snapshot.calendar.selectedDate.slice(-2)) : 0;
  return (
    <div className="booking-visual-root" ref={ref} aria-hidden="true" data-scene-entered={entered} data-scene-visible={visible}>
      <div className="booking-scene-gradient" aria-hidden="true" />
      {mounted ? (
        <SceneBoundary fallback={<div className="booking-scene-fallback" />}>
          <Suspense fallback={<div className="booking-scene-fallback" />}>
            <Canvas
              className="booking-webgl-canvas"
              dpr={[1, 1.35]}
              frameloop={running ? "always" : "demand"}
              camera={{ position: [0, 0, 6], fov: 34, near: 0.1, far: 50 }}
              gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
              onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
            >
              <FitCamera width={3.65} height={2.5} />
              <ambientLight intensity={0.95} />
              <directionalLight position={[-2, 4, 5]} intensity={2.9} color="#e0f4ff" />
              <pointLight position={[2, 1, 2]} intensity={2.7} color="#f4c84b" />
              <pointLight position={[-2, -1, -1]} intensity={1.4} color="#49bde8" />
              <Suspense fallback={null}>
                <BookingScene month={snapshot.calendar.month} day={day} eventCount={snapshot.calendar.eventCount} motion={running} />
              </Suspense>
            </Canvas>
          </Suspense>
        </SceneBoundary>
      ) : (
        <div className="booking-scene-fallback" />
      )}
      <div className="booking-scene-glass-chip">
        <span className="booking-chip-led" />
        <span>{snapshot.calendar.selectedDate ? `DAY ${String(day).padStart(2, "0")}` : "OPEN SCHEDULE"}</span>
      </div>
      <span className="booking-scene-count">{String(snapshot.calendar.eventCount).padStart(2, "0")} PUBLISHED DATES</span>
    </div>
  );
}

function ContactVisual({ motion, snapshot }) {
  const { ref, entered, mounted, visible } = useVisibility("220px", { unloadDelay: 900 });
  const running = motion && visible;
  const inquiry = snapshot.inquiry;
  return (
    <div className="contact-visual-root" ref={ref} aria-hidden="true" data-scene-entered={entered} data-scene-visible={visible}>
      <div className="booking-scene-gradient" aria-hidden="true" />
      {mounted ? (
        <SceneBoundary fallback={<div className="contact-scene-fallback" />}>
          <Suspense fallback={<div className="contact-scene-fallback" />}>
            <Canvas
              className="contact-webgl-canvas"
              dpr={[1, 1.25]}
              frameloop={running ? "always" : "demand"}
              camera={{ position: [0, 0, 5], fov: 34, near: 0.1, far: 50 }}
              gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
              onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
            >
              <FitCamera width={3.7} height={1.8} padding={1.16} />
              <ambientLight intensity={0.95} />
              <directionalLight position={[-3, 4, 4]} intensity={2.7} color="#e3f5ff" />
              <pointLight position={[2, 1, 3]} intensity={2.8} color="#ff7948" />
              <pointLight position={[-2, -1, -1]} intensity={1.5} color="#55c9e9" />
              <Suspense fallback={null}>
                <ContactScene jobType={inquiry.jobType} hasDate={Boolean(inquiry.date)} motion={running} />
              </Suspense>
            </Canvas>
          </Suspense>
        </SceneBoundary>
      ) : (
        <div className="contact-scene-fallback" />
      )}
      <div className="contact-scene-glass-chip">
        <span className="contact-chip-led" />
        <span>{inquiry.jobType ? "BRIEF READY" : "CREW ONLINE"}</span>
        <Icon name="diagonal" size={11} />
      </div>
    </div>
  );
}

export default function BookingContactExperience({ motion }) {
  const snapshot = useBookingSnapshot();
  const bookingTarget = document.getElementById("booking-scene-mount");
  const contactTarget = document.getElementById("contact-scene-mount");
  return (
    <>
      {bookingTarget && createPortal(<BookingVisual motion={motion} snapshot={snapshot} />, bookingTarget)}
      {contactTarget && createPortal(<ContactVisual motion={motion} snapshot={snapshot} />, contactTarget)}
    </>
  );
}
