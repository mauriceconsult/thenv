// app/(dashboard)/layout.tsx

import { Footer } from "@/components/footer";
import { Navbar } from "./_components/navbar";
import { Sidebar } from "./_components/sidebar";

const DashboardLayout = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  return (
    <div className="min-h-full flex flex-col">

      {/* ── Fixed top navbar ── */}
      <div className="h-[80px] md:pl-56 fixed inset-x-0 top-0 z-50">
        <Navbar />
      </div>

      {/* ── Fixed sidebar — desktop only ── */}
      <div className="hidden md:flex h-full w-56 flex-col fixed inset-y-0 z-40">
        <Sidebar />
      </div>

      {/* ── Scrollable content area + footer ── */}
      <main className="md:pl-56 pt-[80px] flex-1 flex flex-col">
        <div className="flex-1">
          {children}
        </div>
        <Footer variant="minimal" />
      </main>

    </div>
  );
};

export default DashboardLayout;
