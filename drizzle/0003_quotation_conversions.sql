CREATE TABLE quotation_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  quotation_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  converted_by uuid NOT NULL,
  converted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_conversion_org_quote_uq UNIQUE (organization_id, quotation_id),
  CONSTRAINT quotation_conversion_org_invoice_uq UNIQUE (organization_id, invoice_id),
  CONSTRAINT quotation_conversion_quote_org_fk
    FOREIGN KEY (quotation_id, organization_id)
    REFERENCES invoices(id, organization_id),
  CONSTRAINT quotation_conversion_invoice_org_fk
    FOREIGN KEY (invoice_id, organization_id)
    REFERENCES invoices(id, organization_id),
  CONSTRAINT quotation_conversion_actor_member_org_fk
    FOREIGN KEY (converted_by, organization_id)
    REFERENCES memberships(user_id, organization_id)
);
