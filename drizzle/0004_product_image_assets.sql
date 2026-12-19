CREATE TABLE product_image_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  mime_type varchar(40) NOT NULL CHECK (mime_type IN ('image/webp', 'image/jpeg', 'image/png')),
  base64_data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_image_asset_id_org_uq UNIQUE (id, organization_id)
);

ALTER TABLE products ADD COLUMN image_asset_id uuid;

ALTER TABLE products
  ADD CONSTRAINT products_image_asset_org_fk
  FOREIGN KEY (image_asset_id, organization_id)
  REFERENCES product_image_assets(id, organization_id);

CREATE INDEX products_image_asset_idx ON products(image_asset_id);
