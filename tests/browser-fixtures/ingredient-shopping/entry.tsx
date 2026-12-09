import { createRoot } from "react-dom/client";
import { AppToaster } from "../../../src/components/app-toaster";
import { ShoppingListPage } from "../../../src/features/shop/shopping-list-page";
createRoot(document.getElementById("root")!).render(
  <>
    <ShoppingListPage />
    <AppToaster dockVisible />
  </>,
);
