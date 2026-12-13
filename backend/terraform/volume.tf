locals {
  # Тот же разделитель U+001F, которым портал помечает назначение тома в описании.
  portal_separator = "\u001f"
  ceph_description = join(local.portal_separator, ["portal-ceph", var.ceph_pool_name, var.description])
  database_description = join(local.portal_separator, [
    "portal-db",
    var.database_engine,
    var.database_cluster_name,
    var.description,
  ])
}

# Отдельный том Ceph. К виртуальной машине не подключается.
# disk_size у zstack_volume задаётся в байтах.
resource "zstack_volume" "ceph" {
  count = var.service_kind == "ceph" ? 1 : 0

  name                 = var.name
  description          = local.ceph_description
  disk_size            = var.ceph_gib * 1024 * 1024 * 1024
  primary_storage_uuid = var.ceph_pool_uuid
}

# База в уже созданном кластере — тот же том данных на пуле Ceph.
# Кластер PostgreSQL или ClickHouse модуль не создаёт.
resource "zstack_volume" "database" {
  count = var.service_kind == "database" ? 1 : 0

  name                 = var.name
  description          = local.database_description
  disk_size            = var.database_gib * 1024 * 1024 * 1024
  primary_storage_uuid = var.database_pool_uuid
}
