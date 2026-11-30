import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { ShoppingListPage } from "../../../src/features/shop/shopping-list-page";
createRoot(document.getElementById("root")!).render(
  <>
    <ShoppingListPage />
    <Toaster />
  </>,
);
