ALTER TABLE "Pedido"
ADD COLUMN "stripeSessionId" TEXT,
ADD COLUMN "pagadoEn" TIMESTAMP(3),
ADD COLUMN "caducadoEn" TIMESTAMP(3);

CREATE UNIQUE INDEX "Pedido_stripeSessionId_key" ON "Pedido"("stripeSessionId");

CREATE TABLE "EventoStripe" (
    "id" TEXT NOT NULL,
    CONSTRAINT "EventoStripe_pkey" PRIMARY KEY ("id")
);
