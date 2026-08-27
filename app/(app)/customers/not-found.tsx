import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <Card className="mx-auto max-w-lg">
      <CardContent className="space-y-4 py-8 text-center">
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">Customer not found</h1>
          <p className="text-sm text-muted-foreground">That customer may have been deleted, or the link is out of date.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button render={<Link href="/customers" />}>All customers</Button>
          <Button variant="outline" render={<Link href="/search" />}>
            Search instead
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
