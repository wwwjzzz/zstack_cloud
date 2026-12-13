# У провайдера ZStack-Robot/zstack нет ресурса Kubernetes namespace.
# terraform_data только записывает заказ портала. Удаление этой записи
# namespace в кластере не удаляет и кластер не создаёт.
# Работающий портал по-прежнему создаёт namespace через REST.
resource "terraform_data" "namespace" {
  count = var.service_kind == "namespace" ? 1 : 0

  input = {
    name         = var.namespace_name
    cluster_name = var.namespace_cluster_name
    cpu          = var.namespace_cpu
    memory_gib   = var.namespace_memory_gib
  }
}
