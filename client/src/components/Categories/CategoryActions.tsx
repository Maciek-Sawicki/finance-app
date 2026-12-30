import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { CategoryDialog } from "@/components/Categories/CategoryDialog";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCategories } from "@/contexts/CategoriesContext";
import type { Category } from "@/lib/types";
import { CategoriesService } from "@/services/categories";

export function CategoryActions({ category }: { category: Category }) {
  const { refreshCategories } = useCategories();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const change = async (action: Promise<unknown>, success: string, failure: string) => {
    try {
      await action;
      toast.success(success);
      refreshCategories();
    } catch (err) {
      console.error(failure, err);
      toast.error(failure);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${category.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>Edit</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              change(
                CategoriesService.update(category._id, { favorite: !category.favorite }),
                category.favorite ? "Removed from favorites" : "Added to favorites",
                "Could not update the category. Try again."
              )
            }
          >
            {category.favorite ? "Remove from favorites" : "Add to favorites"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDeleteOpen(true)}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CategoryDialog open={editOpen} onClose={() => setEditOpen(false)} category={category} />
      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${category.name}?`}
        description="Its transactions stay, but without a category. Budgets and recurring transactions that use it stop."
        onConfirm={() =>
          change(CategoriesService.delete(category._id), `${category.name} deleted`, "Could not delete the category. Try again.")
        }
      />
    </>
  );
}
