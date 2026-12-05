import { getCurrentCustomer } from "@/lib/customer";
import { NewOrderForm } from "@/components/customer/NewOrderForm";

export default async function NewOrderPage() {
  const customer = await getCurrentCustomer();
  return <NewOrderForm customerId={customer.id} />;
}
