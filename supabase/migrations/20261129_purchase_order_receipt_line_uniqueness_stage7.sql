-- One PO line may appear only once in a single GRN.
-- Combined quantity checks also run in the private GRN creation RPC.
create unique index if not exists goods_receipt_lines_grn_po_line_uidx
on public.goods_receipt_lines(goods_receipt_id,purchase_order_line_id)
where purchase_order_line_id is not null;