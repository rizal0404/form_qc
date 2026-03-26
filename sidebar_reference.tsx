import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type ElementType,
} from "react";
import { motion, AnimatePresence } from "framer-motion";

/* =========================
   THEME (Mock)
========================= */
const THEME = {
  colors: {
    background: "#0b1220",
    divider: "#1f2937",
    text: "#cbd5e1",
    link: "#60a5fa",
    primary: "#22c55e",
    inputBg: "#111827",
    activeText: "#22c55e",
    info: "#38bdf8",
    warn: "#f59e0b",
  },
};

/* =========================
   SIDEBAR CONTEXT
========================= */
type SidebarContextType = {
  isCollapsed: boolean;
  setIsCollapsed: (v: boolean) => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (v: boolean) => void;
  toggleCollapse: () => void;
  openMobileMenu: () => void;
  closeMobileMenu: () => void;
};

const SidebarContext = createContext<SidebarContextType | null>(null);

export const SidebarProvider = ({ children }: { children: ReactNode }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useEffect(() => {
    const res = () => {
      if (window.innerWidth >= 768) setIsMobileOpen(false);
    };
    window.addEventListener("resize", res);
    return () => window.removeEventListener("resize", res);
  }, []);

  return (
    <SidebarContext.Provider
      value={{
        isCollapsed,
        setIsCollapsed,
        isMobileOpen,
        setIsMobileOpen,
        toggleCollapse: () => setIsCollapsed((p) => !p),
        openMobileMenu: () => {
          setIsMobileOpen(true);
          setIsCollapsed(false);
        },
        closeMobileMenu: () => setIsMobileOpen(false),
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
};

export const useSidebar = () => {
  const c = useContext(SidebarContext);
  if (!c) throw new Error("useSidebar must be used inside provider");
  return c;
};

/* =========================
   HEADER
========================= */
const SidebarHeader = () => {
  const { isCollapsed, toggleCollapse } = useSidebar();

  return (
    <div className="p-4 flex justify-between items-center">
      {!isCollapsed && <h1 style={{ color: THEME.colors.link }}>My App</h1>}

      <button onClick={toggleCollapse}>
        {isCollapsed ? "➡️" : "⬅️"}
      </button>
    </div>
  );
};

/* =========================
   SEARCH
========================= */
const SidebarSearch = () => {
  const { isCollapsed } = useSidebar();
  const ref = useRef<HTMLInputElement>(null);

  return (
    <div className="p-2">
      <input
        ref={ref}
        placeholder="Search..."
        style={{
          width: "100%",
          padding: "8px",
          background: THEME.colors.inputBg,
          color: "white",
        }}
      />
    </div>
  );
};

/* =========================
   MENU
========================= */
const SidebarMenu = () => {
  const items = ["Dashboard", "Projects", "Settings"];
  const { isCollapsed } = useSidebar();

  return (
    <ul>
      {items.map((item) => (
        <li key={item} style={{ padding: "10px" }}>
          {isCollapsed ? "•" : item}
        </li>
      ))}
    </ul>
  );
};

/* =========================
   PROFILE
========================= */
const SidebarProfile = () => {
  return (
    <div style={{ padding: "10px", borderTop: "1px solid gray" }}>
      <p>Aura Neuralis</p>
      <small>aura@atheros.ai</small>
    </div>
  );
};

/* =========================
   SIDEBAR CONTENT
========================= */
const SidebarContent = () => {
  const { isCollapsed, isMobileOpen, closeMobileMenu } = useSidebar();

  return (
    <>
      <AnimatePresence>
        {isMobileOpen && (
          <motion.div
            onClick={closeMobileMenu}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
            }}
          />
        )}
      </AnimatePresence>

      <motion.aside
        animate={{ width: isCollapsed ? "80px" : "240px" }}
        style={{
          background: THEME.colors.background,
          color: THEME.colors.text,
          height: "100vh",
          position: "fixed",
        }}
      >
        <SidebarHeader />
        <SidebarSearch />
        <SidebarMenu />
        <SidebarProfile />
      </motion.aside>
    </>
  );
};

/* =========================
   MAIN EXPORT
========================= */
export default function Sidebar() {
  return (
    <SidebarProvider>
      <SidebarContent />
    </SidebarProvider>
  );
}