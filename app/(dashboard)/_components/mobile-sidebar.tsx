import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Sidebar } from "./sidebar";

export const MobileSidebar = () => {
  return (
    <Sheet>
      <SheetTrigger className="md:hidden pr-4 hover:opacity-75 transition">
        <SheetTitle>
          <Menu />
        </SheetTitle>
      </SheetTrigger>
      <SheetContent side="left" className="p-0 bg-white">
        <SheetDescription className="sr-only">
          Site navigation
        </SheetDescription>
        <Sidebar />
      </SheetContent>
    </Sheet>
  );
};
